import { eq } from 'drizzle-orm';
import { db, whatsappTemplates } from '@engage/db';
import { workspaceContext } from '@/lib/auth/session';
import { body, handle, HttpError, json } from '@/lib/http';

export const GET = handle(async () => {
  const { workspaceId } = await workspaceContext('read');
  const rows = await db.select().from(whatsappTemplates).where(eq(whatsappTemplates.workspaceId, workspaceId));
  return json({ templates: rows });
});

export const POST = handle(async (req: Request) => {
  const { workspaceId } = await workspaceContext('write_inbox', 'ws_agent');
  const { name, language, body: content } = await body<{ name?: string; language?: string; body?: string }>(req);
  if (!name?.trim() || !content?.trim()) throw new HttpError(400, 'name and body required');
  const [tpl] = await db
    .insert(whatsappTemplates)
    .values({
      workspaceId,
      name: name.trim(),
      language: language?.trim() || 'en',
      body: content.trim(),
      metaStatus: 'approved',
    })
    .returning();
  return json({ template: tpl }, 201);
});
