'use client';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useEffect, useState } from 'react';
import { Button, cn, Select } from '@engage/ui';
import { api } from '@/lib/client';

const NAV = [
  ['/inbox', 'Inbox'], ['/crm', 'CRM'], ['/broadcasts', 'Broadcasts'], ['/gmb', 'Reputation (GMB)'],
  ['/ai-studio', 'AI Studio'], ['/help-center', 'Help Center'], ['/settings/members', 'Team'], ['/settings/billing', 'Billing & BYOK'],
] as const;

export function Shell({ email, children }: { email: string; children: React.ReactNode }) {
  const path = usePathname();
  const [warn, setWarn] = useState<string | null>(null);
  useEffect(() => {
    const es = new EventSource('/api/events');
    es.onmessage = (m) => { try { const e = JSON.parse(m.data); if (e.type === 'quota.warning') setWarn(`${e.payload.resource.replace(/_/g, ' ')} is at ${e.payload.threshold}% of your plan limit.`); } catch {} };
    return () => es.close();
  }, []);
  const [ws, setWs] = useState<{ workspaces: Array<{ id: string; name: string }>; activeId: string | null } | null>(null);
  useEffect(() => { api('/api/workspaces').then(setWs).catch(() => {}); }, []);

  async function switchWs(id: string) { await api('/api/workspaces', { method: 'PUT', json: { workspaceId: id } }); window.location.reload(); }
  async function addWs() {
    const name = prompt('Client workspace name?'); if (!name) return;
    try { const r = await api('/api/workspaces', { method: 'POST', json: { name } }); await switchWs(r.workspace.id); }
    catch (e) { alert((e as Error).message); }
  }
  async function logout() { await api('/api/auth/logout', { method: 'POST' }); window.location.href = '/login'; }

  return (
    <div className="flex min-h-screen">
      <aside className="flex w-60 shrink-0 flex-col border-r border-slate-200 bg-white p-3">
        <div className="mb-4 px-2 text-lg font-bold text-indigo-700">Saas100 Engage</div>
        <label className="mb-1 px-2 text-xs font-medium uppercase text-slate-500" htmlFor="ws">Workspace</label>
        <Select id="ws" value={ws?.activeId ?? ''} onChange={(e) => switchWs(e.target.value)}>
          {!ws?.activeId && <option value="">Select…</option>}
          {ws?.workspaces.map((w) => <option key={w.id} value={w.id}>{w.name}</option>)}
        </Select>
        <Button variant="ghost" className="mt-1 justify-start" onClick={addWs}>+ New client workspace</Button>
        <nav className="mt-4 flex flex-1 flex-col gap-0.5">
          {NAV.map(([href, label]) => (
            <Link key={href} href={href} className={cn('rounded-md px-2 py-1.5 text-sm', path.startsWith(href) ? 'bg-indigo-50 font-medium text-indigo-700' : 'text-slate-700 hover:bg-slate-100')}>{label}</Link>
          ))}
        </nav>
        <div className="border-t border-slate-200 pt-3 text-xs text-slate-500">
          <div className="truncate px-2">{email}</div>
          <Button variant="ghost" className="mt-1 w-full justify-start" onClick={logout}>Sign out</Button>
        </div>
      </aside>
      <main className="min-w-0 flex-1 p-6">
        {warn && <div role="alert" className="mb-4 flex items-center justify-between rounded-md bg-amber-100 px-3 py-2 text-sm text-amber-900"><span>{warn} <Link className="underline" href="/settings/billing">Upgrade</Link></span><button aria-label="Dismiss" onClick={() => setWarn(null)}>✕</button></div>}
        {children}
      </main>
    </div>
  );
}
