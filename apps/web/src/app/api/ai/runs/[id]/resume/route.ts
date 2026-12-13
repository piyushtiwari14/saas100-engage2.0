import { and, eq } from 'drizzle-orm';
import { aiWorkflowRuns, db } from '@engage/db';
import { enqueueWorkflow } from '@engage/channels';
import { workspaceContext } from '@/lib/auth/session';
import { handle, HttpError, json } from '@/lib/http';

type Ctx = { params: Promise<{ id: string }> };

/**
 * Human approval / manual resume. The token is derived from the paused node, so repeated clicks
 * and duplicate callbacks produce the same BullMQ jobId and the engine consumes the token only once.
 */
export const POST = handle(async (_req: Request, { params }: Ctx) => {
  const { workspaceId } = await workspaceContext('write_inbox', 'ws_agent');
  const { id } = await params;
  const [run] = await db.select().from(aiWorkflowRuns).where(and(eq(aiWorkflowRuns.id, id), eq(aiWorkflowRuns.workspaceId, workspaceId)));
  if (!run) throw new HttpError(404, 'Not found');
  if (run.status !== 'waiting' || !run.waitingNodeId) throw new HttpError(409, 'Run is not waiting');
  await enqueueWorkflow({ workspaceId, runId: id, resumeToken: `approve:${run.waitingNodeId}` });
  return json({ ok: true }, 202);
});
