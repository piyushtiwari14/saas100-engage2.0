import { and, asc, eq } from 'drizzle-orm';
import { conversations, db, messages } from '@engage/db';
import { OutboundBlockedError, sendOutboundMessage } from '@engage/channels';
import { workspaceContext } from '@/lib/auth/session';
import { body, handle, HttpError, json } from '@/lib/http';

type Ctx = { params: Promise<{ id: string }> };

export const GET = handle(async (_req: Request, { params }: Ctx) => {
  const { workspaceId } = await workspaceContext('read');
  const { id } = await params;
  const [c] = await db.select({ id: conversations.id }).from(conversations).where(and(eq(conversations.id, id), eq(conversations.workspaceId, workspaceId)));
  if (!c) throw new HttpError(404, 'Not found');
  const rows = await db.select().from(messages).where(and(eq(messages.conversationId, id), eq(messages.workspaceId, workspaceId))).orderBy(asc(messages.createdAt));
  return json({ messages: rows });
});

export const POST = handle(async (req: Request, { params }: Ctx) => {
  const { workspaceId, userId } = await workspaceContext('write_inbox', 'ws_agent');
  const { id } = await params;
  const { body: text } = await body<{ body?: string }>(req);
  if (!text?.trim()) throw new HttpError(400, 'body required');
  try {
    const r = await sendOutboundMessage({ workspaceId, conversationId: id, body: text.trim(), senderType: 'agent', senderId: userId });
    return json(r, 201);
  } catch (e) {
    if (e instanceof OutboundBlockedError) throw new HttpError(402, e.message);
    if ((e as Error).message === 'Conversation not found') throw new HttpError(404, 'Not found');
    throw new HttpError(502, (e as Error).message);
  }
});
