'use client';
import { useState } from 'react';
import Link from 'next/link';
import { Button, Card, Input } from '@engage/ui';
import { api } from '@/lib/client';

export function AuthForm({ mode }: { mode: 'login' | 'register' }) {
  const [f, setF] = useState({ email: '', password: '', name: '', organizationName: '' });
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);
  const set = (k: keyof typeof f) => (e: React.ChangeEvent<HTMLInputElement>) => setF({ ...f, [k]: e.target.value });
  async function submit(e: React.FormEvent) {
    e.preventDefault(); setBusy(true); setErr('');
    try { await api(`/api/auth/${mode}`, { method: 'POST', json: f }); window.location.href = '/inbox'; }
    catch (x) { setErr((x as Error).message); setBusy(false); }
  }
  return (
    <main className="flex min-h-screen items-center justify-center p-4">
      <Card className="w-full max-w-sm">
        <h1 className="mb-1 text-lg font-semibold">{mode === 'login' ? 'Sign in' : 'Create your agency account'}</h1>
        <p className="mb-4 text-sm text-slate-500">Saas100 Engage</p>
        <form onSubmit={submit} className="space-y-3">
          {mode === 'register' && <>
            <Input placeholder="Your name" value={f.name} onChange={set('name')} />
            <Input placeholder="Agency name" value={f.organizationName} onChange={set('organizationName')} />
          </>}
          <Input type="email" required placeholder="Email" value={f.email} onChange={set('email')} autoComplete="email" />
          <Input type="password" required minLength={mode === 'register' ? 8 : undefined} placeholder="Password" value={f.password} onChange={set('password')} autoComplete={mode === 'login' ? 'current-password' : 'new-password'} />
          {err && <p role="alert" className="text-sm text-red-600">{err}</p>}
          <Button type="submit" disabled={busy} className="w-full">{mode === 'login' ? 'Sign in' : 'Create account'}</Button>
        </form>
        <p className="mt-4 text-center text-sm text-slate-500">
          {mode === 'login' ? <>No account? <Link className="text-indigo-600" href="/register">Register</Link></> : <>Have an account? <Link className="text-indigo-600" href="/login">Sign in</Link></>}
        </p>
      </Card>
    </main>
  );
}
