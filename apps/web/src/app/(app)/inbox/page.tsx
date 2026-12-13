'use client';
import { useCallback, useEffect, useState } from 'react';
import { Badge, Button, Card, PageHeader, Select, Textarea } from '@engage/ui';
import { api, useApi, useWorkspaceEvents } from '@/lib/client';

const TONE: Record<string, 'green' | 'amber' | 'slate' | 'indigo'> = { whatsapp: 'green', email: 'indigo', livechat: 'amber', gmb_review: 'slate' };

export default function Inbox() {
  const [status, setStatus] = useState('open');
  const list = useApi<{ conversations: any[] }>(`/api/conversations?status=${status}`);
  const macros = useApi<{ macros: Array<{ id: string; name: string; body: string }> }>('/api/macros');
  const [sel, setSel] = useState<string | null>(null);
  const [msgs, setMsgs] = useState<any[]>([]);
  const [text, setText] = useState('');
  const [err, setErr] = useState('');

  const loadMsgs = useCallback(async (id: string) => setMsgs((await api(`/api/conversations/${id}/messages`)).messages), []);
  useEffect(() => { if (sel) void loadMsgs(sel); }, [sel, loadMsgs]);
  useWorkspaceEvents(useCallback(() => { void list.reload(); if (sel) void loadMsgs(sel); }, [list, sel, loadMsgs]));

  async function send() {
    if (!sel || !text.trim()) return;
    setErr('');
    try { await api(`/api/conversations/${sel}/messages`, { method: 'POST', json: { body: text } }); setText(''); await loadMsgs(sel); await list.reload(); }
    catch (e) { setErr((e as Error).message); }
  }
  async function setConvStatus(s: string) { if (sel) { await api(`/api/conversations/${sel}`, { method: 'PATCH', json: { status: s } }); await list.reload(); } }

  const now = Date.now();
  return (
    <>
      <PageHeader title="Inbox">
        <Select value={status} onChange={(e) => setStatus(e.target.value)} aria-label="Status filter" className="w-36">
          {['open', 'pending', 'resolved', 'closed'].map((s) => <option key={s}>{s}</option>)}
        </Select>
      </PageHeader>
      <div className="grid grid-cols-[320px_1fr] gap-4">
        <Card className="max-h-[75vh] overflow-y-auto p-0">
          {list.error && <p className="p-3 text-sm text-red-600">{list.error}</p>}
          {list.data?.conversations.length === 0 && <p className="p-4 text-sm text-slate-500">No {status} conversations.</p>}
          {list.data?.conversations.map((c) => (
            <button key={c.id} onClick={() => setSel(c.id)} className={`block w-full border-b border-slate-100 p-3 text-left hover:bg-slate-50 ${sel === c.id ? 'bg-indigo-50' : ''}`}>
              <div className="flex items-center justify-between"><span className="truncate text-sm font-medium">{c.contactName}</span><Badge tone={TONE[c.channel]}>{c.channel}</Badge></div>
              <div className="mt-0.5 truncate text-xs text-slate-500">{c.subject ?? '—'}</div>
              {c.slaDueAt && new Date(c.slaDueAt).getTime() < now && c.status === 'open' && <Badge tone="red">SLA breached</Badge>}
            </button>
          ))}
        </Card>
        <Card className="flex max-h-[75vh] flex-col">
          {!sel ? <p className="text-sm text-slate-500">Select a conversation.</p> : <>
            <div className="mb-2 flex gap-2">
              <Button variant="secondary" onClick={() => setConvStatus('resolved')}>Resolve</Button>
              <Button variant="ghost" onClick={() => setConvStatus('open')}>Reopen</Button>
            </div>
            <div className="flex-1 space-y-2 overflow-y-auto">
              {msgs.map((m) => (
                <div key={m.id} className={`max-w-[75%] rounded-lg px-3 py-2 text-sm ${m.direction === 'outbound' ? 'ml-auto bg-indigo-600 text-white' : 'bg-slate-100'}`}>
                  <div className="whitespace-pre-wrap">{m.body}</div>
                  <div className="mt-1 text-[10px] opacity-70">{m.senderType} · {new Date(m.createdAt).toLocaleString()}</div>
                </div>
              ))}
            </div>
            {err && <p role="alert" className="mt-2 text-sm text-red-600">{err}</p>}
            <div className="mt-3 flex gap-2">
              <Textarea rows={2} value={text} onChange={(e) => setText(e.target.value)} placeholder="Reply…" aria-label="Reply" />
              <div className="flex flex-col gap-1">
                <Button onClick={send}>Send</Button>
                <Select aria-label="Macro" value="" onChange={(e) => { const m = macros.data?.macros.find((x) => x.id === e.target.value); if (m) setText(m.body); }}>
                  <option value="">Macro…</option>
                  {macros.data?.macros.map((m) => <option key={m.id} value={m.id}>{m.name}</option>)}
                </Select>
              </div>
            </div>
          </>}
        </Card>
      </div>
    </>
  );
}
