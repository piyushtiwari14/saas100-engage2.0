import { and, desc, eq, inArray } from 'drizzle-orm';
import { broadcastRecipients, broadcasts, contacts, db, whatsappTemplates } from '@engage/db';
import { enqueueBroadcast } from '@engage/channels';
import { workspaceContext } from '@/lib/auth/session';
import { body, handle, HttpError, json } from '@/lib/http';

export const GET = handle(async () => {
  const { workspaceId } = await workspaceContext('read');
  const rows = await db
    .select({
      id: broadcasts.id,
      templateId: broadcasts.templateId,
      templateName: whatsappTemplates.name,
      status: broadcasts.status,
      scheduledAt: broadcasts.scheduledAt,
      createdAt: broadcasts.createdAt,
    })
    .from(broadcasts)
    .innerJoin(whatsappTemplates, eq(whatsappTemplates.id, broadcasts.templateId))
    .where(eq(broadcasts.workspaceId, workspaceId))
    .orderBy(desc(broadcasts.createdAt))
    .limit(50);
  return json({ broadcasts: rows });
});

export const POST = handle(async (req: Request) => {
  const { workspaceId } = await workspaceContext('write_inbox', 'ws_agent');
  const { templateId, contactIds, scheduledAt } = await body<{
    templateId?: string;
    contactIds?: string[];
    scheduledAt?: string;
  }>(req);

  if (!templateId) throw new HttpError(400, 'templateId required');
  const [tpl] = await db
    .select()
    .from(whatsappTemplates)
    .where(and(eq(whatsappTemplates.id, templateId), eq(whatsappTemplates.workspaceId, workspaceId)));
  if (!tpl) throw new HttpError(404, 'Template not found');

  const targetContacts =
    contactIds && contactIds.length
      ? await db
          .select({ id: contacts.id })
          .from(contacts)
          .where(and(eq(contacts.workspaceId, workspaceId), inArray(contacts.id, contactIds)))
      : await db.select({ id: contacts.id }).from(contacts).where(eq(contacts.workspaceId, workspaceId)).limit(500);

  if (!targetContacts.length) throw new HttpError(400, 'No eligible contacts found');

  const scheduleDate = scheduledAt ? new Date(scheduledAt) : null;
  const created = await db.transaction(async (tx) => {
    const [b] = await tx
      .insert(broadcasts)
      .values({ workspaceId, templateId, status: 'queued', scheduledAt: scheduleDate })
      .returning();
    await tx.insert(broadcastRecipients).values(
      targetContacts.map((c) => ({
        workspaceId,
        broadcastId: b!.id,
        contactId: c.id,
        status: 'queued',
      })),
    );
    return b!;
  });

  const delay = scheduleDate ? Math.max(0, scheduleDate.getTime() - Date.now()) : 0;
  await enqueueBroadcast({ workspaceId, broadcastId: created.id }, delay);
  return json({ broadcast: created, recipientCount: targetContacts.length }, 201);
});
