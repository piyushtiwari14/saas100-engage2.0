import { and, eq } from 'drizzle-orm';
import {
  assertQuotaAvailable, contactIdentities, contacts, conversations, db, gmbLocations, gmbReviews, messages,
  recordUsageEvent, workspaces,
} from '@engage/db';
import { sendEmail } from './email';
import { getGoogleAccessToken, replyToReview } from './gmb';
import { publishWorkspaceEvent } from './realtime';
import { sendWhatsAppMessage } from './whatsapp';
import { notifyQuotaWarning } from './quota-notify';

export class OutboundBlockedError extends Error {}

/** Sends a reply on the conversation's own channel, stores it, and notifies the workspace. Tenant-checked by workspaceId. */
export async function sendOutboundMessage(input: {
  workspaceId: string;
  conversationId: string;
  body: string;
  senderType: 'agent' | 'ai' | 'system';
  senderId?: string;
}): Promise<{ messageId: string }> {
  const { workspaceId, conversationId, body } = input;
  const [conv] = await db
    .select()
    .from(conversations)
    .where(and(eq(conversations.id, conversationId), eq(conversations.workspaceId, workspaceId)));
  if (!conv) throw new Error('Conversation not found');
  const [contact] = await db.select().from(contacts).where(and(eq(contacts.id, conv.contactId), eq(contacts.workspaceId, workspaceId)));
  if (!contact) throw new Error('Contact not found');
  const [ws] = await db.select({ orgId: workspaces.organizationId }).from(workspaces).where(eq(workspaces.id, workspaceId));

  let providerId = '';
  if (conv.channel === 'whatsapp') {
    const q = await assertQuotaAvailable(ws!.orgId, 'whatsapp_messages', 1);
    if (!q.allowed) throw new OutboundBlockedError('WhatsApp message quota reached');
    const to = contact.phone ?? (await identityKey(workspaceId, contact.id, 'whatsapp'));
    if (!to) throw new Error('Contact has no WhatsApp number');
    providerId = (await sendWhatsAppMessage(workspaceId, to, body)).providerMessageId;
    await recordUsageEvent({ orgId: ws!.orgId, workspaceId, resource: 'whatsapp_messages', quantity: 1, fundingSource: 'platform' });
    await notifyQuotaWarning(ws!.orgId, workspaceId, 'whatsapp_messages');
  } else if (conv.channel === 'email') {
    if (!contact.email) throw new Error('Contact has no email');
    providerId = (await sendEmail(workspaceId, contact.email, `Re: ${conv.subject ?? 'Your message'}`, body)).providerMessageId;
  } else if (conv.channel === 'gmb_review') {
    const [r] = await db
      .select({ review: gmbReviews, resource: gmbLocations.resourceName })
      .from(gmbReviews)
      .innerJoin(gmbLocations, eq(gmbLocations.id, gmbReviews.locationId))
      .where(and(eq(gmbReviews.workspaceId, workspaceId), eq(gmbReviews.conversationId, conversationId)));
    if (!r?.resource) throw new Error('Review location not linked');
    await replyToReview(await getGoogleAccessToken(workspaceId), r.resource, r.review.googleReviewId, body);
    await db.update(gmbReviews).set({ replyText: body, replyStatus: 'published' }).where(eq(gmbReviews.id, r.review.id));
  } // livechat: delivered to the widget via the realtime event below

  const [m] = await db
    .insert(messages)
    .values({ workspaceId, conversationId, direction: 'outbound', senderType: input.senderType, senderId: input.senderId ?? null, body, externalId: providerId || null })
    .returning({ id: messages.id });
  await db.update(conversations).set({ lastMessageAt: new Date(), status: 'pending' }).where(eq(conversations.id, conversationId));
  await publishWorkspaceEvent(workspaceId, { type: 'message.created', payload: { conversationId, messageId: m!.id, channel: conv.channel } }).catch(() => {});
  return { messageId: m!.id };
}

async function identityKey(workspaceId: string, contactId: string, channel: 'whatsapp') {
  const [i] = await db
    .select({ k: contactIdentities.externalId })
    .from(contactIdentities)
    .where(and(eq(contactIdentities.workspaceId, workspaceId), eq(contactIdentities.contactId, contactId), eq(contactIdentities.channel, channel)));
  return i?.k;
}
