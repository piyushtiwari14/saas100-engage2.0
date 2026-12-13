'use client';
import { useState } from 'react';
import { Badge, Button, Card, Input, PageHeader, Select, Textarea } from '@engage/ui';
import { api, useApi } from '@/lib/client';

export default function HelpAdmin() {
  const d = useApi<{ articles: any[]; collections: any[] }>('/api/help/articles');
  const kb = useApi<{ bases: any[] }>('/api/ai/knowledge');
  const [kbId, setKbId] = useState('');
  const ws = useApi<{ workspaces: any[]; activeId: string }>('/api/workspaces');
  const [a, setA] = useState({ id: '', title: '', body: '', collectionTitle: '', published: true });
  const [msg, setMsg] = useState('');
  const slug = ws.data?.workspaces.find((w) => w.id === ws.data?.activeId)?.slug;
  async function save() {
    try { await api('/api/help/articles', { method: 'POST', json: { ...a, id: a.id || undefined } }); setMsg('Saved'); setA({ id: '', title: '', body: '', collectionTitle: '', published: true }); await d.reload(); }
    catch (e) { setMsg((e as Error).message); }
  }
  return (
    <>
      <PageHeader title="Help Center">{slug && <a className="text-sm text-indigo-600" href={`/help/${slug}`} target="_blank" rel="noreferrer">Open public site ↗</a>}</PageHeader>
      {msg && <p role="status" className="mb-3 text-sm">{msg}</p>}
      <div className="grid gap-4 md:grid-cols-2">
        <Card className="space-y-2">
          <h2 className="font-medium">{a.id ? 'Edit article' : 'New article'}</h2>
          <Input placeholder="Title" value={a.title} onChange={(e) => setA({ ...a, title: e.target.value })} />
          <Input placeholder="Collection (optional)" value={a.collectionTitle} onChange={(e) => setA({ ...a, collectionTitle: e.target.value })} />
          <Textarea rows={8} placeholder="Article body" value={a.body} onChange={(e) => setA({ ...a, body: e.target.value })} />
          <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={a.published} onChange={(e) => setA({ ...a, published: e.target.checked })} /> Published</label>
          <Button onClick={save}>Save</Button>
        </Card>
        <Card className="space-y-2 md:col-span-2"><h2 className="font-medium">Use in AI</h2>
          <div className="flex gap-2"><Select value={kbId} onChange={(e) => setKbId(e.target.value)} aria-label="Knowledge base"><option value="">Knowledge base…</option>{kb.data?.bases.map((b) => <option key={b.id} value={b.id}>{b.name}</option>)}</Select>
            <Button variant="secondary" disabled={!kbId} onClick={async () => { try { const r = await api('/api/help/index', { method: 'POST', json: { knowledgeBaseId: kbId } }); setMsg(`Indexed ${r.articles} articles (${r.chunks} chunks)`); } catch (e) { setMsg((e as Error).message); } }}>Index published articles</Button></div></Card>
        <Card className="p-0">{d.data?.articles.map((x) => (
          <button key={x.id} onClick={() => setA({ id: x.id, title: x.title, body: x.body, collectionTitle: '', published: x.published })} className="flex w-full items-center justify-between border-b border-slate-100 p-3 text-left text-sm hover:bg-slate-50">
            <span>{x.title}</span><Badge tone={x.published ? 'green' : 'slate'}>{x.published ? 'published' : 'draft'}</Badge>
          </button>
        ))}{d.data?.articles.length === 0 && <p className="p-4 text-sm text-slate-500">No articles yet.</p>}</Card>
      </div>
    </>
  );
}
