import { eq } from 'drizzle-orm';
import { db, mcpTools } from '@engage/db';
import { workspaceContext } from '@/lib/auth/session';
import { body, handle, HttpError, json } from '@/lib/http';

export const GET = handle(async () => {
  const { workspaceId } = await workspaceContext('read');
  return json({ tools: await db.select().from(mcpTools).where(eq(mcpTools.workspaceId, workspaceId)) });
});
export const POST = handle(async (req: Request) => {
  const { workspaceId } = await workspaceContext('manage_workspace', 'ws_admin');
  const { name, kind, url, description } = await body<any>(req);
  if (!name || !['mcp', 'webhook'].includes(kind)) throw new HttpError(400, 'name and kind (mcp|webhook) required');
  try { if (!['http:', 'https:'].includes(new URL(url).protocol)) throw 0; } catch { throw new HttpError(400, 'valid http(s) url required'); }
  const [t] = await db.insert(mcpTools).values({ workspaceId, name, kind, config: { url, description } }).returning();
  return json({ tool: t }, 201);
});
