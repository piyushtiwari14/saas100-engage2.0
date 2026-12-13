import { and, asc, eq } from 'drizzle-orm';
import { contactIdentities, conversations, db, messages, workspaces } from '@engage/db';
import { getRedis, ingestInboundMessage } from '@engage/channels';
import { triggerWorkflows } from '@/lib/automation';
import { body, handle, HttpError, json } from '@/lib/http';

type Ctx = { params: Promise<{ workspaceId: string }> };
const UUID = /^[0-9a-f-]{36}$/i;
const cors = { 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Headers': 'content-type', 'Access-Control-Allow-Methods': 'GET,POST,OPTIONS' };
const withCors = (r: Response) => { for (const [k, v] of Object.entries(cors)) r.headers.set(k, v); return r; };

export const OPTIONS = async () => new Response(null, { status: 204, headers: cors });

/** Public widget endpoint: visitor posts a message (rate-limited per IP+workspace). */
export const POST = handle(async (req: Request, { params }: Ctx) => {
  const { workspaceId } = await params;
  if (!UUID.test(workspaceId)) throw new HttpError(404, 'Not found');
  const { visitorId, body: text, name, email } = await body<{ visitorId?: string; body?: string; name?: string; email?: string }>(req);
  if (!visitorId || !/^[\w-]{8,64}$/.test(visitorId) || !text?.trim() || text.length > 4000) throw new HttpError(400, 'visitorId and body required');

  const ip = req.headers.get('x-forwarded-for')?.split(',')[0]?.trim() ?? 'unknown';
  const key = `rl:livechat:${workspaceId}:${ip}`;
  const redis = getRedis();
  const n = await redis.incr(key).catch(() => 0);
  if (n === 1) await redis.expire(key, 60).catch(() => {});
  if (n > 20) throw new HttpError(429, 'Too many messages');

  const [ws] = await db.select({ id: workspaces.id }).from(workspaces).where(eq(workspaces.id, workspaceId));
  if (!ws) throw new HttpError(404, 'Not found');
  const r = await ingestInboundMessage({ workspaceId, channel: 'livechat', externalId: visitorId, senderName: name, email, body: text.trim() });
  await triggerWorkflows(workspaceId, r.conversationId, r.messageId, text).catch(() => {});
  return withCors(json({ conversationId: r.conversationId }, 201));
});

/** Poll replies. Only returns messages when visitorId owns the conversation. */
export const GET = handle(async (req: Request, { params }: Ctx) => {
  const { workspaceId } = await params;
  const u = new URL(req.url);
  const cid = u.searchParams.get('conversationId') ?? '', vid = u.searchParams.get('visitorId') ?? '';
  if (!UUID.test(workspaceId) || !UUID.test(cid) || !vid) throw new HttpError(404, 'Not found');
  const [own] = await db.select({ id: conversations.id }).from(conversations)
    .innerJoin(contactIdentities, eq(contactIdentities.contactId, conversations.contactId))
    .where(and(eq(conversations.id, cid), eq(conversations.workspaceId, workspaceId), eq(contactIdentities.channel, 'livechat'), eq(contactIdentities.externalId, vid)));
  if (!own) throw new HttpError(404, 'Not found');
  const rows = await db.select({ id: messages.id, direction: messages.direction, body: messages.body, createdAt: messages.createdAt }).from(messages).where(eq(messages.conversationId, cid)).orderBy(asc(messages.createdAt));
  return withCors(json({ messages: rows }));
});
