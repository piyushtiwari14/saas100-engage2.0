import { and, eq } from 'drizzle-orm';
import { contacts, conversations, db } from '@engage/db';
import { sendEmail, sendWhatsAppMessage } from '@engage/channels';
import { csatToken } from '@/lib/csat';
import { workspaceContext } from '@/lib/auth/session';
import { body, handle, HttpError, json } from '@/lib/http';

type Ctx = { params: Promise<{ id: string }> };

export const PATCH = handle(async (req: Request, { params }: Ctx) => {
  const { workspaceId } = await workspaceContext('write_inbox', 'ws_agent');
  const { id } = await params;
  const b = await body<{ status?: string; assigneeId?: string | null }>(req);
  const set: Record<string, unknown> = {};
  if (b.status) {
    if (!['open', 'pending', 'resolved', 'closed'].includes(b.status)) throw new HttpError(400, 'bad status');
    set.status = b.status;
  }
  if ('assigneeId' in b) set.assigneeId = b.assigneeId;
  if (!Object.keys(set).length) throw new HttpError(400, 'nothing to update');
  const [before] = await db.select({ status: conversations.status, channel: conversations.channel, contactId: conversations.contactId }).from(conversations).where(and(eq(conversations.id, id), eq(conversations.workspaceId, workspaceId)));
  if (!before) throw new HttpError(404, 'Not found');
  await db.update(conversations).set(set).where(and(eq(conversations.id, id), eq(conversations.workspaceId, workspaceId)));
  if (b.status === 'resolved' && before.status !== 'resolved') void sendCsatSurvey(workspaceId, id, before.channel, before.contactId, req);
  return json({ ok: true });
});

/** Best-effort CSAT request on resolve (email / WhatsApp). Failures never affect the status change. */
async function sendCsatSurvey(workspaceId: string, conversationId: string, channel: string, contactId: string, req: Request) {
  try {
    const [c] = await db.select().from(contacts).where(and(eq(contacts.id, contactId), eq(contacts.workspaceId, workspaceId)));
    if (!c) return;
    const origin = process.env.APP_URL ?? new URL(req.url).origin;
    const link = `${origin}/csat?c=${conversationId}&t=${csatToken(conversationId)}`;
    const text = `Thanks for contacting us. How did we do? Rate your experience: ${link}`;
    if (channel === 'email' && c.email) await sendEmail(workspaceId, c.email, 'How did we do?', text);
    else if (channel === 'whatsapp' && c.phone) await sendWhatsAppMessage(workspaceId, c.phone, text);
  } catch (e) { console.error('csat send failed', (e as Error).message); }
}
