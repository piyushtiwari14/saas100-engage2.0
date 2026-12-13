import { desc, eq } from 'drizzle-orm';
import { aiWorkflows, db } from '@engage/db';
import { workspaceContext } from '@/lib/auth/session';
import { body, handle, HttpError, json } from '@/lib/http';

export const GET = handle(async () => {
  const { workspaceId } = await workspaceContext('read');
  const workflows = await db
    .select()
    .from(aiWorkflows)
    .where(eq(aiWorkflows.workspaceId, workspaceId))
    .orderBy(desc(aiWorkflows.createdAt));
  return json({ workflows });
});

export const POST = handle(async (req: Request) => {
  const { workspaceId } = await workspaceContext('manage_workspace', 'ws_admin');
  const { name, graph } = await body<{ name?: string; graph?: { nodes: unknown[]; edges: unknown[] } }>(req);
  if (!name?.trim()) throw new HttpError(400, 'name required');
  const [workflow] = await db
    .insert(aiWorkflows)
    .values({
      workspaceId,
      name: name.trim(),
      graph: graph ?? { nodes: [], edges: [] },
    })
    .returning();
  return json({ workflow }, 201);
});
