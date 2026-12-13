'use client';
import { Suspense, useState } from 'react';
import { useSearchParams } from 'next/navigation';
import { Button, Card, Input } from '@engage/ui';
import { api } from '@/lib/client';

function Form() {
  const token = useSearchParams().get('token') ?? '';
  const [f, setF] = useState({ name: '', password: '' });
  const [err, setErr] = useState('');
  async function submit(e: React.FormEvent) {
    e.preventDefault();
    try { await api('/api/auth/accept-invite', { method: 'POST', json: { token, ...f } }); window.location.href = '/inbox'; } catch (x) { setErr((x as Error).message); }
  }
  return (
    <main className="flex min-h-screen items-center justify-center p-4">
      <Card className="w-full max-w-sm">
        <h1 className="mb-3 text-lg font-semibold">Accept your invite</h1>
        <form onSubmit={submit} className="space-y-3">
          <Input placeholder="Your name" value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} />
          <Input type="password" required minLength={8} placeholder="Choose a password" autoComplete="new-password" value={f.password} onChange={(e) => setF({ ...f, password: e.target.value })} />
          {err && <p role="alert" className="text-sm text-red-600">{err}</p>}
          <Button type="submit" className="w-full">Join</Button>
        </form>
      </Card>
    </main>
  );
}
export default function Page() { return <Suspense><Form /></Suspense>; }
