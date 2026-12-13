import { and, eq } from 'drizzle-orm';
import { enqueueWorkflow } from '@engage/channels';
import { aiWorkflowRuns, aiWorkflows, db } from '@engage/db';
import { startWorkflowRun, type Graph } from '@engage/ai';

/** After an inbound message: resume runs paused on `await_reply`, else start workflows triggered by inbound messages. */
export async function triggerWorkflows(workspaceId: string, conversationId: string, messageId: string, text: string) {
  const runs = await db.select().from(aiWorkflowRuns).where(and(eq(aiWorkflowRuns.workspaceId, workspaceId), eq(aiWorkflowRuns.status, 'waiting')));
  let resumed = false;
  for (const r of runs) {
    if ((r.state as any)?.vars?.conversationId !== conversationId) continue;
    const [wf] = await db.select().from(aiWorkflows).where(eq(aiWorkflows.id, r.workflowId));
    const node = (wf?.graph as Graph | undefined)?.nodes.find((n) => n.id === r.waitingNodeId);
    if (node?.type !== 'await_reply') continue;
    await enqueueWorkflow({ workspaceId, runId: r.id, resumeToken: `msg:${messageId}` });
    resumed = true;
  }
  if (resumed) return;
  const active = runs.some((r) => (r.state as any)?.vars?.conversationId === conversationId);
  if (active) return;
  for (const wf of await db.select().from(aiWorkflows).where(eq(aiWorkflows.workspaceId, workspaceId))) {
    const start = (wf.graph as Graph).nodes.find((n) => n.type === 'start');
    if (start?.data?.trigger !== 'inbound_message') continue;
    const runId = await startWorkflowRun(workspaceId, wf.id, { message: text, conversationId });
    await enqueueWorkflow({ workspaceId, runId });
  }
}
