'use client';
import { useState } from 'react';
import { Badge, Button, Card, Input, PageHeader, Select, Textarea } from '@engage/ui';
import { api, useApi } from '@/lib/client';

export default function Broadcasts() {
  const bc = useApi<{ broadcasts: any[] }>('/api/broadcasts');
  const tpl = useApi<{ templates: any[] }>('/api/whatsapp/templates');
  const [t, setT] = useState({ name: '', language: 'en', body: '' });
  const [b, setB] = useState({ templateId: '', scheduledAt: '' });
  const [msg, setMsg] = useState('');
  const run = async (fn: () => Promise<unknown>, ok: string) => { try { await fn(); setMsg(ok); await Promise.all([bc.reload(), tpl.reload()]); } catch (e) { setMsg((e as Error).message); } };

  return (
    <>
      <PageHeader title="WhatsApp Broadcasts" />
      {msg && <p role="status" className="mb-3 text-sm text-slate-600">{msg}</p>}
      <div className="grid gap-4 md:grid-cols-2">
        <Card className="space-y-2">
          <h2 className="font-medium">Register approved template</h2>
          <Input placeholder="template_name (as approved in Meta)" value={t.name} onChange={(e) => setT({ ...t, name: e.target.value })} />
          <Input placeholder="Language (en)" value={t.language} onChange={(e) => setT({ ...t, language: e.target.value })} />
          <Textarea rows={3} placeholder="Hi {{1}}, your order {{2}} is ready." value={t.body} onChange={(e) => setT({ ...t, body: e.target.value })} />
          <Button onClick={() => run(() => api('/api/whatsapp/templates', { method: 'POST', json: t }), 'Template saved')}>Save template</Button>
        </Card>
        <Card className="space-y-2">
          <h2 className="font-medium">New broadcast</h2>
          <p className="text-xs text-slate-500">Sends to all contacts with a phone number. {'{{1}}'}=name, {'{{2}}'}=email, {'{{3}}'}=phone. Rate-limited and quota-checked.</p>
          <Select value={b.templateId} onChange={(e) => setB({ ...b, templateId: e.target.value })} aria-label="Template">
            <option value="">Template…</option>{tpl.data?.templates.map((x) => <option key={x.id} value={x.id}>{x.name}</option>)}
          </Select>
          <Input type="datetime-local" value={b.scheduledAt} onChange={(e) => setB({ ...b, scheduledAt: e.target.value })} aria-label="Schedule (optional)" />
          <Button onClick={() => confirm('Send this broadcast?') && run(() => api('/api/broadcasts', { method: 'POST', json: { templateId: b.templateId, scheduledAt: b.scheduledAt ? new Date(b.scheduledAt).toISOString() : undefined } }), 'Broadcast queued')}>Send</Button>
        </Card>
      </div>
      <Card className="mt-4 p-0">
        <table className="w-full text-sm">
          <thead className="border-b text-left text-xs uppercase text-slate-500"><tr><th className="p-3">Created</th><th>Status</th><th>Recipients</th><th>Sent</th><th>Failed</th></tr></thead>
          <tbody>{bc.data?.broadcasts.map((x) => (
            <tr key={x.id} className="border-b border-slate-100"><td className="p-3">{new Date(x.createdAt).toLocaleString()}</td><td><Badge tone={x.status === 'completed' ? 'green' : x.status === 'paused_quota' ? 'red' : 'amber'}>{x.status}</Badge></td><td>{x.recipients}</td><td>{x.sent}</td><td>{x.failed}</td></tr>
          ))}</tbody>
        </table>
        {bc.data?.broadcasts.length === 0 && <p className="p-4 text-sm text-slate-500">No broadcasts yet.</p>}
      </Card>
    </>
  );
}
