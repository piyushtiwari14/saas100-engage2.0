import { timingSafeEqual } from 'node:crypto';
import { getWorkspaceSecretPlaintext, workspaces, db } from '@engage/db';
import { eq } from 'drizzle-orm';
import { ingestInboundMessage, parseInboundWhatsApp, verifyMetaSignature } from '@engage/channels';
import { triggerWorkflows } from '@/lib/automation';
import { handle, HttpError, json } from '@/lib/http';

type Ctx = { params: Promise<{ workspaceId: string }> };
const UUID = /^[0-9a-f-]{36}$/i;
const safeEq = (a: string, b: string) => a.length === b.length && timingSafeEqual(Buffer.from(a), Buffer.from(b));

/** Meta webhook verification handshake. */
export const GET = handle(async (req: Request, { params }: Ctx) => {
  const { workspaceId } = await params;
  const u = new URL(req.url);
  const expected = UUID.test(workspaceId) ? await getWorkspaceSecretPlaintext(workspaceId, 'meta_whatsapp', 'verify_token') : null;
  const given = u.searchParams.get('hub.verify_token') ?? '';
  if (!expected || u.searchParams.get('hub.mode') !== 'subscribe' || !safeEq(expected, given)) throw new HttpError(403, 'Forbidden');
  return new Response(u.searchParams.get('hub.challenge') ?? '', { status: 200 });
});

export const POST = handle(async (req: Request, { params }: Ctx) => {
  const { workspaceId } = await params;
  if (!UUID.test(workspaceId)) throw new HttpError(404, 'Not found');
  const raw = await req.text();
  const secret = await getWorkspaceSecretPlaintext(workspaceId, 'meta_whatsapp', 'app_secret');
  if (!secret || !verifyMetaSignature(raw, req.headers.get('x-hub-signature-256') ?? '', secret)) throw new HttpError(401, 'Invalid signature');
  const [ws] = await db.select({ id: workspaces.id }).from(workspaces).where(eq(workspaces.id, workspaceId));
  if (!ws) throw new HttpError(404, 'Not found');

  let payload: unknown;
  try { payload = JSON.parse(raw); } catch { throw new HttpError(400, 'Invalid JSON'); }
  for (const m of parseInboundWhatsApp(payload)) {
    const r = await ingestInboundMessage({ workspaceId, channel: 'whatsapp', externalId: m.from, senderName: m.name, body: m.body, providerMessageId: m.id });
    if (!r.duplicate) await triggerWorkflows(workspaceId, r.conversationId, r.messageId, m.body).catch((e) => console.error('workflow trigger', e));
  }
  return json({ ok: true }); // Meta retries on non-2xx, so ack once the signature checks out
});
