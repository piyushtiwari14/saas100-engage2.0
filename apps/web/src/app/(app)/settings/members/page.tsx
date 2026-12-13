'use client';
import { useState } from 'react';
import { Badge, Button, Card, Input, PageHeader, Select } from '@engage/ui';
import { api, useApi } from '@/lib/client';

export default function Members() {
  const m = useApi<{ members: any[] }>('/api/members');
  const [f, setF] = useState({ email: '', wsRole: 'ws_agent', orgRole: 'org_member' });
  const [msg, setMsg] = useState('');
  async function add() {
    try { const r = await api('/api/members', { method: 'POST', json: f }); setMsg(r.inviteUrl ? `Invite link (also emailed if email is configured): ${r.inviteUrl}` : 'Member added'); setF({ ...f, email: '' }); await m.reload(); }
    catch (e) { setMsg((e as Error).message); }
  }
  async function remove(userId: string, org: boolean) {
    if (!confirm(org ? 'Remove from the whole organization?' : 'Remove from this workspace?')) return;
    try { await api(`/api/members?userId=${userId}${org ? '&org=1' : ''}`, { method: 'DELETE' }); await m.reload(); } catch (e) { setMsg((e as Error).message); }
  }
  return (
    <>
      <PageHeader title="Team & access" />
      {m.error && <p className="mb-3 text-sm text-slate-500">Member management requires workspace admin access.</p>}
      {msg && <p role="status" className="mb-3 break-all text-sm text-slate-600">{msg}</p>}
      <Card className="mb-4 flex flex-wrap items-center gap-2">
        <Input className="w-64" type="email" placeholder="Email" value={f.email} onChange={(e) => setF({ ...f, email: e.target.value })} />
        <Select className="w-40" value={f.wsRole} onChange={(e) => setF({ ...f, wsRole: e.target.value })} aria-label="Workspace role">
          <option value="ws_admin">ws_admin</option><option value="ws_agent">ws_agent</option><option value="ws_viewer">ws_viewer (client)</option>
        </Select>
        <Select className="w-40" value={f.orgRole} onChange={(e) => setF({ ...f, orgRole: e.target.value })} aria-label="Organization role">
          <option value="org_member">org_member</option><option value="org_admin">org_admin</option>
        </Select>
        <Button onClick={add} disabled={!f.email}>Add / invite</Button>
      </Card>
      <Card className="p-0">
        <table className="w-full text-sm"><thead className="border-b text-left text-xs uppercase text-slate-500"><tr><th className="p-3">Member</th><th>Org role</th><th>Workspace role</th><th /></tr></thead>
          <tbody>{m.data?.members.map((x) => (
            <tr key={x.userId} className="border-b border-slate-100"><td className="p-3">{x.name ?? x.email}{x.invitePending && <> <Badge tone="amber">invite pending</Badge></>}</td><td>{x.orgRole}</td><td>{x.wsRole ?? '—'}</td>
              <td className="space-x-1 text-right">{x.orgRole !== 'org_owner' && <><Button variant="ghost" onClick={() => remove(x.userId, false)}>Remove from workspace</Button><Button variant="ghost" onClick={() => remove(x.userId, true)}>Remove from org</Button></>}</td></tr>
          ))}</tbody></table>
      </Card>
    </>
  );
}
