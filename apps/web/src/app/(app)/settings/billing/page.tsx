'use client';
import { useState } from 'react';
import { Badge, Button, Card, Input, PageHeader, Select } from '@engage/ui';
import { api, useApi } from '@/lib/client';

const fmt = (resource: string, n: number) => (resource === 'storage_bytes' ? `${(n / 1_073_741_824).toFixed(2)} GB` : Math.round(n).toLocaleString());

export default function Billing() {
  const b = useApi<any>('/api/billing');
  const s = useApi<{ secrets: any[]; allowed: Record<string, string[]> }>('/api/settings/secrets');
  const ws = useApi<{ activeId: string }>('/api/workspaces');
  const [f, setF] = useState({ provider: 'openai', keyName: 'api_key', value: '' });
  const [msg, setMsg] = useState('');
  async function saveSecret() {
    try { await api('/api/settings/secrets', { method: 'PUT', json: f }); setF({ ...f, value: '' }); setMsg('Key saved (encrypted)'); await s.reload(); } catch (e) { setMsg((e as Error).message); }
  }
  async function upgrade(tier: string) {
    try { const r = await api('/api/billing/checkout', { method: 'POST', json: { tier } }); window.location.href = r.url; } catch (e) { setMsg((e as Error).message); }
  }
  const origin = typeof window === 'undefined' ? '' : window.location.origin;
  const wid = ws.data?.activeId;

  return (
    <>
      <PageHeader title="Billing & BYOK">{b.data && <Badge tone={b.data.plan.status === 'active' ? 'green' : 'red'}>{b.data.plan.label} · {b.data.plan.status}</Badge>}</PageHeader>
      {msg && <p role="status" className="mb-3 text-sm text-slate-600">{msg}</p>}
      {(b.error || s.error) && <p className="mb-3 text-sm text-slate-500">Billing and key management require workspace admin access.</p>}
      {b.data && <Card className="mb-4">
        <h2 className="mb-3 font-medium">Usage this period</h2>
        <div className="space-y-3">{b.data.meters.map((m: any) => {
          const pct = Math.min(100, (m.used / m.limit) * 100);
          return (
            <div key={m.resource}>
              <div className="flex justify-between text-sm"><span>{m.resource.replace(/_/g, ' ')}{m.allowOverage && <span className="ml-2 text-xs text-slate-500">(metered overage)</span>}</span><span>{fmt(m.resource, m.used)} / {fmt(m.resource, m.limit)}</span></div>
              <div className="mt-1 h-2 rounded bg-slate-100"><div className={`h-2 rounded ${pct >= 100 ? 'bg-red-500' : pct >= 80 ? 'bg-amber-500' : 'bg-indigo-500'}`} style={{ width: `${pct}%` }} /></div>
            </div>
          );
        })}</div>
        {b.data.byokUsage.length > 0 && <p className="mt-3 text-xs text-slate-500">BYOK usage (not counted against credits): {b.data.byokUsage.map((u: any) => `${u.resource} ${Math.round(u.total)}`).join(' · ')}</p>}
        <div className="mt-4 flex gap-2">{b.data.plans.map((p: any) => <Button key={p.tier} variant="secondary" onClick={() => upgrade(p.tier)}>Upgrade to {p.label}</Button>)}</div>
      </Card>}
      <Card className="mb-4 space-y-2">
        <h2 className="font-medium">Bring your own keys</h2>
        <p className="text-xs text-slate-500">Keys are AES-256-GCM encrypted and never shown again. With your own LLM key, AI usage bypasses platform credits (subscription still applies).</p>
        <div className="flex flex-wrap gap-2">
          <Select className="w-44" value={f.provider} onChange={(e) => setF({ provider: e.target.value, keyName: s.data?.allowed[e.target.value]?.[0] ?? '', value: '' })} aria-label="Provider">{Object.keys(s.data?.allowed ?? { openai: [] }).map((p) => <option key={p}>{p}</option>)}</Select>
          <Select className="w-44" value={f.keyName} onChange={(e) => setF({ ...f, keyName: e.target.value })} aria-label="Key">{(s.data?.allowed[f.provider] ?? []).map((k) => <option key={k}>{k}</option>)}</Select>
          <Input className="w-72" type="password" autoComplete="off" placeholder="Secret value" value={f.value} onChange={(e) => setF({ ...f, value: e.target.value })} />
          <Button onClick={saveSecret} disabled={!f.value}>Save</Button>
        </div>
        <table className="mt-2 w-full text-sm"><tbody>{s.data?.secrets.map((x) => <tr key={x.id} className="border-t border-slate-100"><td className="py-1">{x.provider}</td><td>{x.keyName}</td><td className="font-mono text-slate-500">{x.hint}</td></tr>)}</tbody></table>
      </Card>
      {wid && <Card className="space-y-1 text-sm">
        <h2 className="font-medium">Channel webhook URLs</h2>
        <div>WhatsApp: <code>{origin}/api/webhooks/whatsapp/{wid}</code></div>
        <div>Inbound email: <code>{origin}/api/webhooks/email/{wid}?token=&lt;inbound_email webhook_token&gt;</code></div>
        <div>Live chat widget: <code>{`<script src="${origin}/widget.js" data-workspace="${wid}"></script>`}</code></div>
      </Card>}
    </>
  );
}
