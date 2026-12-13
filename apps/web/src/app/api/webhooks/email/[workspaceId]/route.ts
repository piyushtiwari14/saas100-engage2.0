import { timingSafeEqual } from 'node:crypto';
import { getWorkspaceSecretPlaintext } from '@engage/db';
import { ingestInboundMessage, parseInboundEmail } from '@engage/channels';
import { triggerWorkflows } from '@/lib/automation';
import { handle, HttpError, json } from '@/lib/http';

type Ctx = { params: Promise<{ workspaceId: string }> };

/** Inbound email webhook (Resend/Postmark/Mailgun). Auth: ?token= matches the workspace's inbound_email/webhook_token secret. */
export const POST = handle(async (req: Request, { params }: Ctx) => {
  const { workspaceId } = await params;
  if (!/^[0-9a-f-]{36}$/i.test(workspaceId)) throw new HttpError(404, 'Not found');
  const expected = await getWorkspaceSecretPlaintext(workspaceId, 'inbound_email', 'webhook_token');
  const given = new URL(req.url).searchParams.get('token') ?? '';
  if (!expected || expected.length !== given.length || !timingSafeEqual(Buffer.from(expected), Buffer.from(given))) throw new HttpError(401, 'Unauthorized');

  const ct = req.headers.get('content-type') ?? '';
  const payload = ct.includes('json') ? await req.json().catch(() => null) : Object.fromEntries(await req.formData());
  const mail = parseInboundEmail(payload);
  if (!mail) throw new HttpError(400, 'Unrecognized email payload');
  const r = await ingestInboundMessage({
    workspaceId, channel: 'email', externalId: mail.fromEmail, email: mail.fromEmail, senderName: mail.fromName,
    subject: mail.subject, body: mail.body, providerMessageId: mail.id,
  });
  if (!r.duplicate) await triggerWorkflows(workspaceId, r.conversationId, r.messageId, mail.body).catch(() => {});
  return json({ ok: true });
});
