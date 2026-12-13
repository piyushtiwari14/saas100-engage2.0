import { describe, it, expect, vi } from 'vitest';

vi.mock('@engage/db', async (orig) => {
  const real = await orig<typeof import('@engage/db')>();
  const { createTestDb } = await import('@engage/db/testing');
  return { ...real, db: await createTestDb() };
});

import { eq } from 'drizzle-orm';
import { aiWorkflowRuns, aiWorkflowSteps, aiWorkflows, db as rawDb } from '@engage/db';
import { seedTenant } from '@engage/db/testing';
import { advanceWorkflowRun, startWorkflowRun } from '../workflow-engine';

const db = rawDb as any;

describe('durable workflow on a real Postgres engine', () => {
  it('pauses at human_approval, resumes once, and ignores duplicate/concurrent resumes', async () => {
    const { workspaceId } = await seedTenant(db);
    const graph = {
      nodes: [{ id: 'n1', type: 'start', data: {} }, { id: 'n2', type: 'human_approval', data: {} }, { id: 'n3', type: 'set_variable', data: { set: { done: 'yes' } } }],
      edges: [{ source: 'n1', target: 'n2' }, { source: 'n2', target: 'n3' }],
    };
    const [wf] = await db.insert(aiWorkflows).values({ workspaceId, name: 'wf', graph }).returning();
    const runId = await startWorkflowRun(workspaceId, wf.id, { message: 'hi' });

    expect((await advanceWorkflowRun(runId)).status).toBe('paused');
    expect((await advanceWorkflowRun(runId)).status).toBe('paused'); // no token: stays paused

    const results = await Promise.all([advanceWorkflowRun(runId, 'approve:n2'), advanceWorkflowRun(runId, 'approve:n2'), advanceWorkflowRun(runId, 'approve:n2')]);
    expect(results.some((r) => r.status === 'completed')).toBe(true);

    const [run] = await db.select().from(aiWorkflowRuns).where(eq(aiWorkflowRuns.id, runId));
    expect(run.status).toBe('completed');
    expect(run.state.vars.done).toBe('yes');
    const steps = await db.select().from(aiWorkflowSteps).where(eq(aiWorkflowSteps.runId, runId));
    expect(steps.filter((s: any) => s.nodeId === 'n3' && s.status === 'completed')).toHaveLength(1); // executed exactly once

    expect((await advanceWorkflowRun(runId, 'approve:n2')).status).toBe('completed'); // late duplicate: no-op
  });
});
