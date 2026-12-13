import { and, eq } from 'drizzle-orm';
import { aiAgents, aiWorkflowRuns, aiWorkflowSteps, aiWorkflows, db } from '@engage/db';
import { complete } from './llm';
import { searchKnowledge } from './rag';
import { callWorkspaceTool } from './mcp';

export interface GraphNode { id: string; type: string; data?: Record<string, any> }
export interface GraphEdge { source: string; target: string; sourceHandle?: string | null }
export interface Graph { nodes: GraphNode[]; edges: GraphEdge[] }

export const PAUSING_TYPES = new Set(['wait', 'human_approval', 'await_reply']);

export interface StepState {
  completedNodeIds: string[];
  currentNodeId: string | null;
  status: 'running' | 'paused' | 'completed' | 'failed';
  usedTokens: string[];
}
export interface StepResult extends StepState { nextNodeId: string | null; ignoredDuplicate?: boolean }

export function nextNodeIdFor(graph: Graph, nodeId: string, handle?: string): string | null {
  const out = graph.edges.filter((e) => e.source === nodeId);
  const pick = (handle !== undefined && out.find((e) => e.sourceHandle === handle)) || out.find((e) => !e.sourceHandle) || out[0];
  return pick?.target ?? null;
}

export function findStartNode(graph: Graph): string | null {
  const targets = new Set(graph.edges.map((e) => e.target));
  return (graph.nodes.find((n) => n.type === 'start') ?? graph.nodes.find((n) => !targets.has(n.id)))?.id ?? null;
}

/**
 * Pure transition: complete the current node and move to its successor.
 * A paused run only advances with a resume token, and a token is honoured once.
 */
export function stepWorkflowGraph(graph: Graph, state: StepState, resumeToken?: string, handle?: string): StepResult {
  if (resumeToken && state.usedTokens.includes(resumeToken)) {
    return { ...state, nextNodeId: state.currentNodeId, ignoredDuplicate: true };
  }
  if (state.status === 'completed' || state.status === 'failed' || !state.currentNodeId) {
    return { ...state, nextNodeId: null, ignoredDuplicate: !!resumeToken };
  }
  if (state.status === 'paused' && !resumeToken) {
    return { ...state, nextNodeId: state.currentNodeId };
  }
  const next = nextNodeIdFor(graph, state.currentNodeId, handle);
  return {
    completedNodeIds: [...state.completedNodeIds, state.currentNodeId],
    currentNodeId: next,
    status: next ? 'running' : 'completed',
    usedTokens: resumeToken ? [...state.usedTokens, resumeToken] : state.usedTokens,
    nextNodeId: next,
  };
}

export const renderVars = (tpl: string, vars: Record<string, unknown>) =>
  tpl.replace(/\{\{\s*([\w.]+)\s*\}\}/g, (_, k) => String(vars[k] ?? ''));

type RunState = { vars: Record<string, unknown>; completedNodeIds: string[]; currentNodeId: string | null; usedTokens: string[] };

export interface WorkflowDeps {
  sendReply(workspaceId: string, vars: Record<string, unknown>, text: string): Promise<void>;
}
export const defaultDeps: WorkflowDeps = { async sendReply() { /* wired by worker */ } };

export async function startWorkflowRun(workspaceId: string, workflowId: string, vars: Record<string, unknown> = {}): Promise<string> {
  const [wf] = await db.select().from(aiWorkflows).where(and(eq(aiWorkflows.id, workflowId), eq(aiWorkflows.workspaceId, workspaceId)));
  if (!wf) throw new Error('Workflow not found');
  const state: RunState = { vars, completedNodeIds: [], currentNodeId: findStartNode(wf.graph as Graph), usedTokens: [] };
  const [run] = await db.insert(aiWorkflowRuns).values({ workspaceId, workflowId, status: 'running', state }).returning({ id: aiWorkflowRuns.id });
  return run!.id;
}

type Outcome = { status: 'running' | 'paused' | 'completed' | 'failed'; resumeAt?: Date };

/**
 * Runs the workflow until it pauses (wait / human_approval / await_reply), completes, or fails.
 * Resume is idempotent: the run row is locked, a token is consumed once, and completed steps are never re-executed.
 */
export async function advanceWorkflowRun(runId: string, resumeToken?: string, deps: WorkflowDeps = defaultDeps): Promise<Outcome> {
  const claimed = await db.transaction(async (tx) => {
    const [run] = await tx.select().from(aiWorkflowRuns).where(eq(aiWorkflowRuns.id, runId)).for('update');
    if (!run) throw new Error('Run not found');
    const st = run.state as unknown as RunState;
    if (run.status === 'completed' || run.status === 'failed' || run.status === 'cancelled') return { run, st, skip: run.status };
    if (resumeToken && st.usedTokens.includes(resumeToken)) return { run, st, skip: 'duplicate' as const };
    if (run.status === 'waiting') {
      if (!resumeToken) return { run, st, skip: 'waiting' as const };
      // Consume token and leave the paused node.
      const [wf] = await tx.select().from(aiWorkflows).where(eq(aiWorkflows.id, run.workflowId));
      const stepped = stepWorkflowGraph(wf!.graph as Graph, { ...st, status: 'paused' }, resumeToken);
      const nextSt: RunState = { ...st, completedNodeIds: stepped.completedNodeIds, currentNodeId: stepped.currentNodeId, usedTokens: stepped.usedTokens };
      await tx.update(aiWorkflowRuns).set({ status: stepped.currentNodeId ? 'running' : 'completed', waitingNodeId: null, resumeAt: null, state: nextSt }).where(eq(aiWorkflowRuns.id, runId));
      return { run: { ...run, status: 'running' as const }, st: nextSt, skip: null };
    }
    return { run, st, skip: null };
  });

  if (claimed.skip) {
    return { status: claimed.skip === 'waiting' ? 'paused' : claimed.skip === 'duplicate' ? (claimed.run.status === 'waiting' ? 'paused' : (claimed.run.status as any)) : (claimed.skip as any) };
  }

  const { run } = claimed;
  const st = claimed.st;
  const [wf] = await db.select().from(aiWorkflows).where(eq(aiWorkflows.id, run.workflowId));
  const graph = wf!.graph as Graph;
  const ws = run.workspaceId;

  const save = (status: 'running' | 'waiting' | 'completed' | 'failed', extra: Partial<typeof aiWorkflowRuns.$inferInsert> = {}) =>
    db.update(aiWorkflowRuns).set({ status, state: st, ...extra }).where(eq(aiWorkflowRuns.id, runId));

  try {
    for (let guard = 0; st.currentNodeId && guard < 200; guard++) {
      const node = graph.nodes.find((n) => n.id === st.currentNodeId);
      if (!node) throw new Error(`Node ${st.currentNodeId} missing`);

      if (PAUSING_TYPES.has(node.type)) {
        const resumeAt = node.type === 'wait' ? new Date(Date.now() + Number(node.data?.seconds ?? 60) * 1000) : null;
        await save('waiting', { waitingNodeId: node.id, resumeAt });
        await db.insert(aiWorkflowSteps).values({ workspaceId: ws, runId, nodeId: node.id, status: 'waiting' });
        return { status: 'paused', resumeAt: resumeAt ?? undefined };
      }

      let handle: string | undefined;
      const output = await executeNode(node, ws, st.vars, deps);
      if (output.vars) Object.assign(st.vars, output.vars);
      handle = output.handle;
      await db.insert(aiWorkflowSteps).values({ workspaceId: ws, runId, nodeId: node.id, status: 'completed', output: output.vars ?? null });

      const stepped = stepWorkflowGraph(graph, { completedNodeIds: st.completedNodeIds, currentNodeId: node.id, status: 'running', usedTokens: st.usedTokens }, undefined, handle);
      st.completedNodeIds = stepped.completedNodeIds;
      st.currentNodeId = stepped.currentNodeId;
      await save('running');
    }
    await save('completed');
    return { status: 'completed' };
  } catch (err) {
    await db.insert(aiWorkflowSteps).values({ workspaceId: ws, runId, nodeId: st.currentNodeId ?? 'unknown', status: 'failed', output: { error: String((err as Error).message) } });
    await save('failed');
    return { status: 'failed' };
  }
}

async function executeNode(node: GraphNode, workspaceId: string, vars: Record<string, unknown>, deps: WorkflowDeps): Promise<{ vars?: Record<string, unknown>; handle?: string }> {
  const d = node.data ?? {};
  switch (node.type) {
    case 'llm': {
      let system: string | undefined = d.system;
      let model: string | undefined = d.model;
      if (d.agentId) {
        const [agent] = await db.select().from(aiAgents).where(and(eq(aiAgents.id, d.agentId), eq(aiAgents.workspaceId, workspaceId)));
        if (agent) { system = system ?? agent.systemPrompt; model = model ?? agent.model; }
      }
      const text = await complete({ workspaceId, model, system, prompt: renderVars(String(d.prompt ?? '{{message}}'), vars) });
      return { vars: { [d.outputVar ?? 'llm_output']: text } };
    }
    case 'knowledge': {
      const hits = await searchKnowledge(workspaceId, String(d.knowledgeBaseId), renderVars(String(d.query ?? '{{message}}'), vars), Number(d.topK ?? 4));
      return { vars: { [d.outputVar ?? 'context']: hits.map((h) => h.content).join('\n---\n') } };
    }
    case 'tool': {
      const result = await callWorkspaceTool(workspaceId, String(d.tool), JSON.parse(renderVars(JSON.stringify(d.args ?? {}), vars)));
      return { vars: { [d.outputVar ?? 'tool_result']: JSON.stringify(result) } };
    }
    case 'condition': {
      const left = String(vars[d.variable] ?? '');
      const ok = d.operator === 'contains' ? left.toLowerCase().includes(String(d.value ?? '').toLowerCase()) : left === String(d.value ?? '');
      return { handle: ok ? 'true' : 'false' };
    }
    case 'send_reply':
      await deps.sendReply(workspaceId, vars, renderVars(String(d.text ?? '{{llm_output}}'), vars));
      return {};
    default: // start, set_variable, unknown no-ops
      return d.set ? { vars: d.set } : {};
  }
}
