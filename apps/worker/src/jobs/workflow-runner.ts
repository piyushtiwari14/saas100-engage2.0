import { and, eq } from 'drizzle-orm';
import { advanceWorkflowRun, type WorkflowDeps } from '@engage/ai';
import { enqueueWorkflow, sendOutboundMessage } from '@engage/channels';
import { aiWorkflowRuns, db } from '@engage/db';

const deps: WorkflowDeps = {
  async sendReply(workspaceId, vars, text) {
    const conversationId = String(vars.conversationId ?? '');
    if (!conversationId) throw new Error('send_reply needs conversationId in run variables');
    await sendOutboundMessage({ workspaceId, conversationId, body: text, senderType: 'ai' });
  },
};

export async function runWorkflowJob(job: { workspaceId: string; runId: string; resumeToken?: string }) {
  // Tenant guard: the job's workspace must own the run.
  const [run] = await db.select({ id: aiWorkflowRuns.id }).from(aiWorkflowRuns).where(and(eq(aiWorkflowRuns.id, job.runId), eq(aiWorkflowRuns.workspaceId, job.workspaceId)));
  if (!run) throw new Error('Run does not belong to workspace');
  const out = await advanceWorkflowRun(job.runId, job.resumeToken, deps);
  if (out.status === 'paused' && out.resumeAt) {
    await enqueueWorkflow({ workspaceId: job.workspaceId, runId: job.runId, resumeToken: `timer:${out.resumeAt.getTime()}` }, Math.max(0, out.resumeAt.getTime() - Date.now()));
  }
  return out;
}
