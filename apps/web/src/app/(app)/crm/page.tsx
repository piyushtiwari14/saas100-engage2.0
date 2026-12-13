'use client';
import { DndContext, type DragEndEvent, useDraggable, useDroppable } from '@dnd-kit/core';
import { useState } from 'react';
import { Button, Card, Input, PageHeader, Select } from '@engage/ui';
import { api, useApi } from '@/lib/client';

function DealCard({ d }: { d: any }) {
  const { attributes, listeners, setNodeRef, transform, isDragging } = useDraggable({ id: d.id });
  return (
    <div ref={setNodeRef} {...listeners} {...attributes}
      style={{ transform: transform ? `translate(${transform.x}px,${transform.y}px)` : undefined }}
      className={`cursor-grab rounded-md border border-slate-200 bg-white p-2 text-sm shadow-sm ${isDragging ? 'z-10 opacity-80' : ''}`}>
      <div className="font-medium">{d.title}</div>
      <div className="text-xs text-slate-500">{d.contactName}{d.value ? ` · $${d.value}` : ''}</div>
    </div>
  );
}
function Column({ s, deals }: { s: any; deals: any[] }) {
  const { setNodeRef, isOver } = useDroppable({ id: s.id });
  return (
    <div ref={setNodeRef} className={`w-60 shrink-0 rounded-lg p-2 ${isOver ? 'bg-indigo-50' : 'bg-slate-100'}`}>
      <div className="mb-2 flex justify-between text-sm font-semibold"><span>{s.name}</span><span className="text-slate-500">{deals.length}</span></div>
      <div className="space-y-2">{deals.map((d) => <DealCard key={d.id} d={d} />)}</div>
    </div>
  );
}

export default function CRM() {
  const board = useApi<{ stages: any[]; deals: any[] }>('/api/deals');
  const contacts = useApi<{ contacts: any[] }>('/api/contacts?limit=200');
  const [deal, setDeal] = useState({ title: '', contactId: '', value: '' });
  const [nc, setNc] = useState({ name: '', email: '', phone: '' });
  const [merge, setMerge] = useState({ sourceId: '', targetId: '' });
  const [msg, setMsg] = useState('');
  const run = async (fn: () => Promise<unknown>, ok = '') => { try { await fn(); setMsg(ok); await Promise.all([board.reload(), contacts.reload()]); } catch (e) { setMsg((e as Error).message); } };

  async function onDragEnd(e: DragEndEvent) {
    if (!e.over || !board.data) return;
    const d = board.data.deals.find((x) => x.id === e.active.id);
    if (!d || d.stageId === e.over.id) return;
    await run(() => api('/api/deals', { method: 'PATCH', json: { id: d.id, stageId: e.over!.id } }));
  }
  async function importCsv(f: File | undefined) {
    if (!f) return;
    await run(async () => { const r = await api('/api/contacts/import', { method: 'POST', body: await f.text(), headers: { 'Content-Type': 'text/csv' } }); setMsg(`Imported: ${r.created} new, ${r.linked} linked, ${r.skipped} skipped`); });
  }

  return (
    <>
      <PageHeader title="CRM">
        <label className="cursor-pointer text-sm text-indigo-600">Import CSV (name,email,phone)<input type="file" accept=".csv,text/csv" className="sr-only" onChange={(e) => importCsv(e.target.files?.[0])} /></label>
      </PageHeader>
      {msg && <p role="status" className="mb-3 text-sm text-slate-600">{msg}</p>}
      <DndContext onDragEnd={onDragEnd}>
        <div className="flex gap-3 overflow-x-auto pb-3">
          {board.data?.stages.map((s) => <Column key={s.id} s={s} deals={board.data!.deals.filter((d) => d.stageId === s.id)} />)}
        </div>
      </DndContext>
      <div className="mt-4 grid gap-4 md:grid-cols-3">
        <Card className="space-y-2">
          <h2 className="font-medium">New deal</h2>
          <Input placeholder="Title" value={deal.title} onChange={(e) => setDeal({ ...deal, title: e.target.value })} />
          <Select value={deal.contactId} onChange={(e) => setDeal({ ...deal, contactId: e.target.value })} aria-label="Contact">
            <option value="">Contact…</option>{contacts.data?.contacts.map((c) => <option key={c.id} value={c.id}>{c.name ?? c.email ?? c.phone}</option>)}
          </Select>
          <Input placeholder="Value" type="number" value={deal.value} onChange={(e) => setDeal({ ...deal, value: e.target.value })} />
          <Button onClick={() => run(() => api('/api/deals', { method: 'POST', json: deal }), 'Deal created')}>Add deal</Button>
        </Card>
        <Card className="space-y-2">
          <h2 className="font-medium">New contact</h2>
          <Input placeholder="Name" value={nc.name} onChange={(e) => setNc({ ...nc, name: e.target.value })} />
          <Input placeholder="Email" value={nc.email} onChange={(e) => setNc({ ...nc, email: e.target.value })} />
          <Input placeholder="Phone (+E.164)" value={nc.phone} onChange={(e) => setNc({ ...nc, phone: e.target.value })} />
          <Button onClick={() => run(async () => { const r = await api('/api/contacts', { method: 'POST', json: nc }); setMsg(r.created ? 'Contact created' : 'Linked to existing contact'); })}>Save</Button>
        </Card>
        <Card className="space-y-2">
          <h2 className="font-medium">Merge duplicates</h2>
          {(['sourceId', 'targetId'] as const).map((k) => (
            <Select key={k} value={merge[k]} onChange={(e) => setMerge({ ...merge, [k]: e.target.value })} aria-label={k === 'sourceId' ? 'Merge from' : 'Merge into'}>
              <option value="">{k === 'sourceId' ? 'Merge from (deleted)…' : 'Merge into (kept)…'}</option>
              {contacts.data?.contacts.map((c) => <option key={c.id} value={c.id}>{c.name ?? c.email ?? c.phone}</option>)}
            </Select>
          ))}
          <Button variant="secondary" onClick={() => confirm('Merge contacts? This cannot be undone.') && run(() => api('/api/contacts/merge', { method: 'POST', json: merge }), 'Merged')}>Merge</Button>
        </Card>
      </div>
    </>
  );
}
