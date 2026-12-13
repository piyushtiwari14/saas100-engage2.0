import { mergeContacts } from '@engage/db';
import { workspaceContext } from '@/lib/auth/session';
import { body, handle, HttpError, json } from '@/lib/http';

export const POST = handle(async (req: Request) => {
  const { workspaceId } = await workspaceContext('write_inbox', 'ws_agent');
  const { sourceId, targetId } = await body<{ sourceId?: string; targetId?: string }>(req);
  if (!sourceId || !targetId) throw new HttpError(400, 'sourceId and targetId required');
  try { await mergeContacts(workspaceId, sourceId, targetId); } catch (e) { throw new HttpError(400, (e as Error).message); }
  return json({ ok: true });
});
