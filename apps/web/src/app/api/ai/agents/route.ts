import { desc, eq } from 'drizzle-orm';
import { aiAgents, db } from '@engage/db';
import { workspaceContext } from '@/lib/auth/session';
import { body, handle, HttpError, json } from '@/lib/http';

export const GET = handle(async () => {
  const { workspaceId } = await workspaceContext('read');
  const agents = await db.select().from(aiAgents).where(eq(aiAgents.workspaceId, workspaceId)).orderBy(desc(aiAgents.createdAt));
  return json({ agents });
});

export const POST = handle(async (req: Request) => {
  const { workspaceId } = await workspaceContext('manage_workspace', 'ws_admin');
  const { name, systemPrompt, model } = await body<{ name?: string; systemPrompt?: string; model?: string }>(req);
  if (!name?.trim()) throw new HttpError(400, 'name required');
  const [agent] = await db
    .insert(aiAgents)
    .values({
      workspaceId,
      name: name.trim(),
      systemPrompt: systemPrompt?.trim() ?? '',
      model: model?.trim() || 'gpt-4o-mini',
    })
    .returning();
  return json({ agent }, 201);
});
