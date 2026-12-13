import { desc, eq } from 'drizzle-orm';
import { aiWorkflowRuns, db } from '@engage/db';
import { startWorkflowRun } from '@engage/ai';
import { enqueueWorkflow } from '@engage/channels';
import { workspaceContext } from '@/lib/auth/session';
import { body, handle, HttpError, json } from '@/lib/http';

export const GET = handle(async () => {
  const { workspaceId } = await workspaceContext('read');
  return json({ runs: await db.select().from(aiWorkflowRuns).where(eq(aiWorkflowRuns.workspaceId, workspaceId)).orderBy(desc(aiWorkflowRuns.createdAt)).limit(50) });
});

export const POST = handle(async (req: Request) => {
  const { workspaceId } = await workspaceContext('write_inbox', 'ws_agent');
  const { workflowId, vars } = await body<{ workflowId?: string; vars?: Record<string, unknown> }>(req);
  if (!workflowId) throw new HttpError(400, 'workflowId required');
  let runId: string;
  try { runId = await startWorkflowRun(workspaceId, workflowId, vars ?? {}); } catch { throw new HttpError(404, 'Workflow not found'); }
  await enqueueWorkflow({ workspaceId, runId });
  return json({ runId }, 201);
});
