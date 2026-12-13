import { and, eq, inArray, sql } from 'drizzle-orm';
import { contacts, conversations, db, messages, resolveOrCreateContact, slaPolicies } from '@engage/db';
import { publishWorkspaceEvent } from './realtime';

export type IngestChannel = 'whatsapp' | 'email' | 'livechat' | 'gmb_review';

export async function ingestInboundMessage(input: {
  workspaceId: string;
  channel: IngestChannel;
  externalId: string;
  body: string;
  senderName?: string;
  subject?: string;
  email?: string;
  providerMessageId?: string;
}): Promise<{ conversationId: string; messageId: string; duplicate: boolean }> {
  const { workspaceId, channel } = input;

  // Idempotent on provider redelivery.
  if (input.providerMessageId) {
    const [dup] = await db
      .select({ id: messages.id, conversationId: messages.conversationId })
      .from(messages)
      .where(and(eq(messages.workspaceId, workspaceId), eq(messages.externalId, input.providerMessageId)))
      .limit(1);
    if (dup) return { conversationId: dup.conversationId, messageId: dup.id, duplicate: true };
  }

  const { contactId } = await resolveOrCreateContact(workspaceId, {
    channel,
    externalId: input.externalId,
    name: input.senderName,
    email: input.email,
  });
  if (input.senderName) {
    await db.update(contacts).set({ name: input.senderName }).where(and(eq(contacts.id, contactId), eq(contacts.workspaceId, workspaceId)));
  }

  const result = await db.transaction(async (tx) => {
    // Serialize per contact+channel so concurrent webhooks reuse one open conversation instead of each creating one.
    await tx.execute(sql`select pg_advisory_xact_lock(hashtext(${`${workspaceId}:${contactId}:${channel}`}))`);
    const [open] = await tx
      .select({ id: conversations.id })
      .from(conversations)
      .where(
        and(
          eq(conversations.workspaceId, workspaceId),
          eq(conversations.contactId, contactId),
          eq(conversations.channel, channel),
          inArray(conversations.status, ['open', 'pending']),
        ),
      )
      .limit(1);

    let conversationId = open?.id;
    if (!conversationId) {
      const [sla] = await tx.select().from(slaPolicies).where(eq(slaPolicies.workspaceId, workspaceId)).limit(1);
      const [c] = await tx
        .insert(conversations)
        .values({
          workspaceId,
          contactId,
          channel,
          subject: input.subject ?? null,
          slaPolicyId: sla?.id ?? null,
          slaDueAt: sla ? new Date(Date.now() + sla.firstResponseMinutes * 60_000) : null,
          lastMessageAt: new Date(),
        })
        .returning({ id: conversations.id });
      conversationId = c!.id;
    } else {
      await tx.update(conversations).set({ lastMessageAt: new Date(), status: 'open' }).where(eq(conversations.id, conversationId));
    }

    const inserted = await tx
      .insert(messages)
      .values({
        workspaceId,
        conversationId,
        direction: 'inbound',
        senderType: 'contact',
        senderId: contactId,
        body: input.body,
        externalId: input.providerMessageId ?? null,
      })
      .onConflictDoNothing()
      .returning({ id: messages.id });
    if (!inserted[0]) return { conversationId, messageId: '', duplicate: true as const };
    return { conversationId, messageId: inserted[0].id, duplicate: false as const };
  });

  if (result.duplicate) {
    const [m] = await db.select({ id: messages.id }).from(messages).where(and(eq(messages.workspaceId, workspaceId), eq(messages.externalId, input.providerMessageId ?? ''))).limit(1);
    return { conversationId: result.conversationId, messageId: m?.id ?? '', duplicate: true };
  }
  await publishWorkspaceEvent(workspaceId, { type: 'message.created', payload: { conversationId: result.conversationId, messageId: result.messageId, channel } }).catch(() => {});
  return { conversationId: result.conversationId, messageId: result.messageId, duplicate: false };
}
