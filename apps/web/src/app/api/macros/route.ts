import { eq } from 'drizzle-orm';
import { db, macros } from '@engage/db';
import { workspaceContext } from '@/lib/auth/session';
import { body, handle, HttpError, json } from '@/lib/http';

export const GET = handle(async () => {
  const { workspaceId } = await workspaceContext('read');
  return json({ macros: await db.select().from(macros).where(eq(macros.workspaceId, workspaceId)) });
});
export const POST = handle(async (req: Request) => {
  const { workspaceId } = await workspaceContext('write_inbox', 'ws_agent');
  const { name, body: text } = await body<{ name?: string; body?: string }>(req);
  if (!name || !text) throw new HttpError(400, 'name and body required');
  const [m] = await db.insert(macros).values({ workspaceId, name, body: text }).returning();
  return json({ macro: m }, 201);
});
