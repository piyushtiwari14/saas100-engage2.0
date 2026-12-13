import { and, eq } from 'drizzle-orm';
import { conversations, db } from '@engage/db';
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
  const r = await db.update(conversations).set(set).where(and(eq(conversations.id, id), eq(conversations.workspaceId, workspaceId))).returning({ id: conversations.id });
  if (!r.length) throw new HttpError(404, 'Not found');
  return json({ ok: true });
});
