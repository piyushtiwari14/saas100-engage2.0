import { and, eq } from 'drizzle-orm';
import { db, helpArticles, knowledgeBases, knowledgeDocuments } from '@engage/db';
import { indexDocument } from '@engage/ai';
import { workspaceContext } from '@/lib/auth/session';
import { body, handle, HttpError, json } from '@/lib/http';

/** POST {knowledgeBaseId}: (re)index every published article into the knowledge base. Re-running replaces earlier copies. */
export const POST = handle(async (req: Request) => {
  const { workspaceId } = await workspaceContext('write_inbox', 'ws_agent');
  const { knowledgeBaseId } = await body<{ knowledgeBaseId?: string }>(req);
  const [kb] = knowledgeBaseId ? await db.select({ id: knowledgeBases.id }).from(knowledgeBases).where(and(eq(knowledgeBases.id, knowledgeBaseId), eq(knowledgeBases.workspaceId, workspaceId))) : [];
  if (!kb) throw new HttpError(404, 'Knowledge base not found');
  const articles = await db.select().from(helpArticles).where(and(eq(helpArticles.workspaceId, workspaceId), eq(helpArticles.published, true)));
  let chunks = 0;
  try {
    for (const a of articles) {
      const title = `Help: ${a.title}`;
      await db.delete(knowledgeDocuments).where(and(eq(knowledgeDocuments.workspaceId, workspaceId), eq(knowledgeDocuments.knowledgeBaseId, kb.id), eq(knowledgeDocuments.title, title)));
      const [doc] = await db.insert(knowledgeDocuments).values({ workspaceId, knowledgeBaseId: kb.id, title }).returning();
      chunks += await indexDocument(workspaceId, doc!.id, `${a.title}\n\n${a.body}`);
    }
  } catch (e) { throw new HttpError(502, `Indexing failed: ${(e as Error).message}`); }
  return json({ articles: articles.length, chunks });
});
