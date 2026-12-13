'use client';
import '@xyflow/react/dist/style.css';
import { addEdge, Background, Controls, ReactFlow, useEdgesState, useNodesState, type Connection, type Edge, type Node } from '@xyflow/react';
import { useCallback, useState } from 'react';
import { Badge, Button, Card, Input, PageHeader, Select, Textarea } from '@engage/ui';
import { api, useApi } from '@/lib/client';

const KINDS: Record<string, Record<string, unknown>> = {
  start: { trigger: 'inbound_message' },
  llm: { prompt: '{{message}}', outputVar: 'llm_output' },
  knowledge: { knowledgeBaseId: '', query: '{{message}}', outputVar: 'context' },
  condition: { variable: 'llm_output', operator: 'contains', value: '' },
  tool: { tool: '', args: {}, outputVar: 'tool_result' },
  wait: { seconds: 60 },
  human_approval: {},
  await_reply: {},
  send_reply: { text: '{{llm_output}}' },
};

// React Flow renders every node as "default"; the engine type lives in data.kind and is swapped in on save.
const toFlow = (g: any): { nodes: Node[]; edges: Edge[] } => ({
  nodes: (g?.nodes ?? []).map((n: any, i: number) => ({ id: n.id, type: 'default', position: n.position ?? { x: 60 + i * 40, y: 40 + i * 70 }, data: { ...n.data, kind: n.type, label: `${n.type}` } })),
  edges: (g?.edges ?? []).map((e: any) => ({ id: e.id ?? `${e.source}-${e.target}`, source: e.source, target: e.target, sourceHandle: e.sourceHandle ?? undefined })),
});

function Editor({ wf, onSaved }: { wf: any | null; onSaved: () => void }) {
  const init = toFlow(wf?.graph);
  const [nodes, setNodes, onNodesChange] = useNodesState<Node>(init.nodes);
  const [edges, setEdges, onEdgesChange] = useEdgesState<Edge>(init.edges);
  const [name, setName] = useState(wf?.name ?? 'New workflow');
  const [sel, setSel] = useState<string | null>(null);
  const [dataText, setDataText] = useState('');
  const [msg, setMsg] = useState('');
  const onConnect = useCallback((c: Connection) => setEdges((es) => addEdge({ ...c, sourceHandle: c.sourceHandle ?? null }, es)), [setEdges]);

  const add = (kind: string) => setNodes((ns) => [...ns, { id: `${kind}_${Date.now().toString(36)}`, type: 'default', position: { x: 80 + ns.length * 30, y: 60 + ns.length * 70 }, data: { ...KINDS[kind], kind, label: kind } }]);
  const selected = nodes.find((n) => n.id === sel);
  const pick = (n: Node) => { setSel(n.id); const { kind: _k, label: _l, ...rest } = n.data as any; setDataText(JSON.stringify(rest, null, 2)); };
  function applyData() {
    try { const parsed = JSON.parse(dataText); setNodes((ns) => ns.map((n) => n.id === sel ? { ...n, data: { ...parsed, kind: (n.data as any).kind, label: (n.data as any).kind } } : n)); setMsg('Node updated'); }
    catch { setMsg('Invalid JSON'); }
  }
  async function save() {
    const graph = {
      nodes: nodes.map((n) => { const { kind, label: _l, ...data } = n.data as any; return { id: n.id, type: kind, data, position: n.position }; }),
      edges: edges.map((e) => ({ id: e.id, source: e.source, target: e.target, sourceHandle: e.sourceHandle ?? null })),
    };
    try { await api('/api/ai/workflows', { method: 'POST', json: { id: wf?.id, name, graph } }); setMsg('Saved'); onSaved(); } catch (e) { setMsg((e as Error).message); }
  }
  return (
    <Card className="space-y-3">
      <div className="flex flex-wrap items-center gap-2">
        <Input className="w-64" value={name} onChange={(e) => setName(e.target.value)} aria-label="Workflow name" />
        {Object.keys(KINDS).map((k) => <Button key={k} variant="secondary" onClick={() => add(k)}>+ {k}</Button>)}
        <Button onClick={save}>Save</Button>
        {msg && <span role="status" className="text-sm text-slate-600">{msg}</span>}
      </div>
      <div className="grid grid-cols-[1fr_280px] gap-3">
        <div className="h-[420px] rounded border border-slate-200">
          <ReactFlow nodes={nodes} edges={edges} onNodesChange={onNodesChange} onEdgesChange={onEdgesChange} onConnect={onConnect} onNodeClick={(_, n) => pick(n)} fitView deleteKeyCode={['Backspace', 'Delete']}>
            <Background /><Controls />
          </ReactFlow>
        </div>
        <div className="space-y-2 text-sm">
          {selected ? <>
            <div className="font-medium">{(selected.data as any).kind} <span className="text-slate-400">({selected.id})</span></div>
            <Textarea rows={12} className="font-mono text-xs" value={dataText} onChange={(e) => setDataText(e.target.value)} aria-label="Node config JSON" />
            <Button variant="secondary" onClick={applyData}>Apply</Button>
            <p className="text-xs text-slate-500">Use {'{{variables}}'}. Condition nodes branch via handles named “true” / “false” (set on the edge). Pausing nodes: wait, human_approval, await_reply.</p>
          </> : <p className="text-slate-500">Click a node to edit its config. Connect nodes by dragging between handles.</p>}
        </div>
      </div>
    </Card>
  );
}

export default function AiStudio() {
  const [tab, setTab] = useState<'workflows' | 'agents' | 'knowledge' | 'tools' | 'runs'>('workflows');
  const wfs = useApi<{ workflows: any[] }>('/api/ai/workflows');
  const agents = useApi<{ agents: any[] }>('/api/ai/agents');
  const kn = useApi<{ bases: any[]; docs: any[] }>('/api/ai/knowledge');
  const tools = useApi<{ tools: any[] }>('/api/ai/tools');
  const runs = useApi<{ runs: any[] }>('/api/ai/runs');
  const [editing, setEditing] = useState<any | null | undefined>(undefined);
  const [a, setA] = useState({ name: '', systemPrompt: '', model: 'gpt-4o-mini' });
  const [k, setK] = useState({ embeddingProvider: 'openai', name: '', knowledgeBaseId: '', title: '', text: '' });
  const [t, setT] = useState({ name: '', kind: 'webhook', url: '', description: '' });
  const [msg, setMsg] = useState('');
  const run = async (fn: () => Promise<unknown>, ok: string) => { try { await fn(); setMsg(ok); await Promise.all([wfs.reload(), agents.reload(), kn.reload(), tools.reload(), runs.reload()]); } catch (e) { setMsg((e as Error).message); } };

  return (
    <>
      <PageHeader title="AI Studio" />
      <div role="tablist" className="mb-4 flex gap-1">
        {(['workflows', 'agents', 'knowledge', 'tools', 'runs'] as const).map((x) => <Button key={x} role="tab" aria-selected={tab === x} variant={tab === x ? 'primary' : 'secondary'} onClick={() => setTab(x)}>{x}</Button>)}
      </div>
      {msg && <p role="status" className="mb-3 text-sm text-slate-600">{msg}</p>}

      {tab === 'workflows' && (editing !== undefined
        ? <><Button variant="ghost" className="mb-2" onClick={() => setEditing(undefined)}>← Back</Button><Editor key={editing?.id ?? 'new'} wf={editing} onSaved={wfs.reload} /></>
        : <Card className="p-0">
          <div className="flex justify-between border-b p-3"><span className="font-medium">Workflows</span><Button onClick={() => setEditing(null)}>New workflow</Button></div>
          {wfs.data?.workflows.map((w) => (
            <div key={w.id} className="flex items-center justify-between border-b border-slate-100 p-3 text-sm">
              <span>{w.name}</span>
              <span className="flex gap-1"><Button variant="secondary" onClick={() => setEditing(w)}>Edit</Button><Button onClick={() => run(() => api('/api/ai/runs', { method: 'POST', json: { workflowId: w.id, vars: { message: 'Test run' } } }), 'Run started')}>Run</Button></span>
            </div>
          ))}
        </Card>)}

      {tab === 'agents' && <div className="grid gap-4 md:grid-cols-2">
        <Card className="space-y-2"><h2 className="font-medium">New agent</h2>
          <Input placeholder="Name" value={a.name} onChange={(e) => setA({ ...a, name: e.target.value })} />
          <Input placeholder="Model (gpt-4o-mini, claude-haiku-5-5, gemini-2.5-flash…)" value={a.model} onChange={(e) => setA({ ...a, model: e.target.value })} />
          <Textarea rows={5} placeholder="System prompt" value={a.systemPrompt} onChange={(e) => setA({ ...a, systemPrompt: e.target.value })} />
          <Button onClick={() => run(() => api('/api/ai/agents', { method: 'POST', json: a }), 'Agent created')}>Create</Button></Card>
        <Card>{agents.data?.agents.map((x) => <div key={x.id} className="border-b border-slate-100 py-2 text-sm"><b>{x.name}</b> <Badge>{x.model}</Badge><div className="text-xs text-slate-500">id: {x.id}</div></div>)}</Card>
      </div>}

      {tab === 'knowledge' && <div className="grid gap-4 md:grid-cols-2">
        <Card className="space-y-2"><h2 className="font-medium">New knowledge base</h2>
          <Input placeholder="Name" value={k.name} onChange={(e) => setK({ ...k, name: e.target.value })} />
          <Select value={k.embeddingProvider} onChange={(e) => setK({ ...k, embeddingProvider: e.target.value })} aria-label="Embedding provider"><option value="openai">Embeddings: OpenAI</option><option value="gemini">Embeddings: Gemini</option></Select>
          <Button onClick={() => run(() => api('/api/ai/knowledge', { method: 'POST', json: { name: k.name, embeddingProvider: k.embeddingProvider } }), 'Knowledge base created')}>Create</Button>
          <h2 className="pt-2 font-medium">Add document</h2>
          <Select value={k.knowledgeBaseId} onChange={(e) => setK({ ...k, knowledgeBaseId: e.target.value })} aria-label="Knowledge base"><option value="">Knowledge base…</option>{kn.data?.bases.map((b) => <option key={b.id} value={b.id}>{b.name}</option>)}</Select>
          <Input placeholder="Title" value={k.title} onChange={(e) => setK({ ...k, title: e.target.value })} />
          <Textarea rows={6} placeholder="Paste text to embed" value={k.text} onChange={(e) => setK({ ...k, text: e.target.value })} />
          <Button onClick={() => run(async () => { const r = await api('/api/ai/knowledge', { method: 'POST', json: { knowledgeBaseId: k.knowledgeBaseId, title: k.title, text: k.text } }); setMsg(`Indexed ${r.chunks} chunks`); }, '')}>Index</Button></Card>
        <Card>{kn.data?.bases.map((b) => <div key={b.id} className="border-b border-slate-100 py-2 text-sm"><b>{b.name}</b> <Badge>{b.embeddingProvider}</Badge> <span className="text-xs text-slate-500">{kn.data!.docs.filter((d) => d.knowledgeBaseId === b.id).length} docs · id {b.id}</span></div>)}</Card>
      </div>}

      {tab === 'tools' && <div className="grid gap-4 md:grid-cols-2">
        <Card className="space-y-2"><h2 className="font-medium">Register tool</h2>
          <Input placeholder="Name" value={t.name} onChange={(e) => setT({ ...t, name: e.target.value })} />
          <Select value={t.kind} onChange={(e) => setT({ ...t, kind: e.target.value })} aria-label="Kind"><option value="webhook">Webhook</option><option value="mcp">MCP server (HTTP)</option></Select>
          <Input placeholder="https://…" value={t.url} onChange={(e) => setT({ ...t, url: e.target.value })} />
          <Input placeholder="Description" value={t.description} onChange={(e) => setT({ ...t, description: e.target.value })} />
          <Button onClick={() => run(() => api('/api/ai/tools', { method: 'POST', json: t }), 'Tool registered')}>Register</Button></Card>
        <Card>{tools.data?.tools.map((x) => <div key={x.id} className="border-b border-slate-100 py-2 text-sm"><b>{x.name}</b> <Badge>{x.kind}</Badge></div>)}</Card>
      </div>}

      {tab === 'runs' && <Card className="p-0">
        {runs.data?.runs.map((r) => (
          <div key={r.id} className="flex items-center justify-between border-b border-slate-100 p-3 text-sm">
            <span>{r.id.slice(0, 8)} · {new Date(r.createdAt).toLocaleString()}</span>
            <span className="flex items-center gap-2"><Badge tone={r.status === 'completed' ? 'green' : r.status === 'failed' ? 'red' : r.status === 'waiting' ? 'amber' : 'indigo'}>{r.status}{r.waitingNodeId ? ` @ ${r.waitingNodeId}` : ''}</Badge>
              {r.status === 'waiting' && <Button onClick={() => run(() => api(`/api/ai/runs/${r.id}/resume`, { method: 'POST' }), 'Resume queued')}>Approve / resume</Button>}</span>
          </div>
        ))}
        {runs.data?.runs.length === 0 && <p className="p-4 text-sm text-slate-500">No runs yet.</p>}
      </Card>}
    </>
  );
}
