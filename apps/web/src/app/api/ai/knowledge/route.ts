import { and, eq } from 'drizzle-orm';
import { db, knowledgeBases, knowledgeDocuments } from '@engage/db';
import { indexDocument } from '@engage/ai';
import { workspaceContext } from '@/lib/auth/session';
import { body, handle, HttpError, json } from '@/lib/http';

export const GET = handle(async () => {
  const { workspaceId } = await workspaceContext('read');
  const [bases, docs] = await Promise.all([
    db.select().from(knowledgeBases).where(eq(knowledgeBases.workspaceId, workspaceId)),
    db.select().from(knowledgeDocuments).where(eq(knowledgeDocuments.workspaceId, workspaceId)),
  ]);
  return json({ bases, docs });
});

/** POST {name, embeddingProvider?} creates a base; POST {knowledgeBaseId, title, text} adds + embeds a document. */
export const POST = handle(async (req: Request) => {
  const { workspaceId } = await workspaceContext('write_inbox', 'ws_agent');
  const b = await body<any>(req);
  if (b.knowledgeBaseId) {
    if (!b.title?.trim() || !b.text?.trim()) throw new HttpError(400, 'title and text required');
    if (b.text.length > 500_000) throw new HttpError(413, 'Document too large');
    const [kb] = await db.select({ id: knowledgeBases.id }).from(knowledgeBases).where(and(eq(knowledgeBases.id, b.knowledgeBaseId), eq(knowledgeBases.workspaceId, workspaceId)));
    if (!kb) throw new HttpError(404, 'Knowledge base not found');
    const [doc] = await db.insert(knowledgeDocuments).values({ workspaceId, knowledgeBaseId: kb.id, title: b.title.trim() }).returning();
    try {
      const chunks = await indexDocument(workspaceId, doc!.id, b.text);
      return json({ document: doc, chunks }, 201);
    } catch (e) {
      await db.delete(knowledgeDocuments).where(eq(knowledgeDocuments.id, doc!.id)); // no half-indexed docs
      throw new HttpError(502, `Indexing failed: ${(e as Error).message}`);
    }
  }
  if (!b.name?.trim()) throw new HttpError(400, 'name required');
  if (b.embeddingProvider && !['openai', 'gemini'].includes(b.embeddingProvider)) throw new HttpError(400, 'embeddingProvider openai|gemini');
  const [kb] = await db.insert(knowledgeBases).values({ workspaceId, name: b.name.trim(), embeddingProvider: b.embeddingProvider ?? 'openai' }).returning();
  return json({ base: kb }, 201);
});
