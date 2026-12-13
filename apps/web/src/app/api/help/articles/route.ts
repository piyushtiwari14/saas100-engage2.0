import { desc, eq } from 'drizzle-orm';
import { db, helpArticles } from '@engage/db';
import { workspaceContext } from '@/lib/auth/session';
import { body, handle, HttpError, json } from '@/lib/http';

export const GET = handle(async () => {
  const { workspaceId } = await workspaceContext('read');
  const articles = await db
    .select()
    .from(helpArticles)
    .where(eq(helpArticles.workspaceId, workspaceId))
    .orderBy(desc(helpArticles.updatedAt));
  return json({ articles });
});

export const POST = handle(async (req: Request) => {
  const { workspaceId } = await workspaceContext('write_inbox', 'ws_agent');
  const { title, body: content, published } = await body<{ title?: string; body?: string; published?: boolean }>(req);
  if (!title?.trim() || !content?.trim()) throw new HttpError(400, 'title and body required');
  const slug =
    title
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-|-$/g, '')
      .slice(0, 60) || `article-${Date.now()}`;
  const [article] = await db
    .insert(helpArticles)
    .values({
      workspaceId,
      title: title.trim(),
      slug,
      body: content.trim(),
      published: Boolean(published ?? true),
    })
    .returning();
  return json({ article }, 201);
});
