import { and, cosineDistance, eq, sql } from 'drizzle-orm';
import { db, knowledgeChunks, knowledgeDocuments } from '@engage/db';
import { embed } from './llm';

const CHARS_PER_TOKEN = 4; // rough heuristic, good enough for chunk sizing

/** Paragraph-aware chunking; oversized paragraphs are hard-split. */
export function chunkText(text: string, maxTokens = 300): string[] {
  const max = maxTokens * CHARS_PER_TOKEN;
  const chunks: string[] = [];
  let cur = '';
  const flush = () => { if (cur.trim()) chunks.push(cur.trim()); cur = ''; };
  for (const para of text.split(/\n\s*\n/)) {
    if (para.length > max) {
      flush();
      for (let i = 0; i < para.length; i += max) chunks.push(para.slice(i, i + max).trim());
    } else if (cur.length + para.length + 2 > max) {
      flush();
      cur = para;
    } else {
      cur += (cur ? '\n\n' : '') + para;
    }
  }
  flush();
  return chunks.filter(Boolean);
}

export async function indexDocument(workspaceId: string, documentId: string, text: string): Promise<number> {
  const chunks = chunkText(text);
  if (!chunks.length) return 0;
  const vectors: number[][] = [];
  for (let i = 0; i < chunks.length; i += 64) vectors.push(...(await embed(workspaceId, chunks.slice(i, i + 64))));
  await db.transaction(async (tx) => {
    await tx.delete(knowledgeChunks).where(and(eq(knowledgeChunks.workspaceId, workspaceId), eq(knowledgeChunks.documentId, documentId)));
    await tx.insert(knowledgeChunks).values(
      chunks.map((content, position) => ({ workspaceId, documentId, position, content, embedding: vectors[position]! })),
    );
  });
  return chunks.length;
}

export async function searchKnowledge(workspaceId: string, knowledgeBaseId: string, query: string, k = 5) {
  const [qv] = await embed(workspaceId, [query]);
  const dist = cosineDistance(knowledgeChunks.embedding, qv!);
  return db
    .select({ content: knowledgeChunks.content, documentId: knowledgeChunks.documentId, score: sql<number>`1 - (${dist})` })
    .from(knowledgeChunks)
    .innerJoin(knowledgeDocuments, eq(knowledgeDocuments.id, knowledgeChunks.documentId))
    .where(and(eq(knowledgeChunks.workspaceId, workspaceId), eq(knowledgeDocuments.knowledgeBaseId, knowledgeBaseId)))
    .orderBy(dist)
    .limit(k);
}
