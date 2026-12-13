'use client';
import { Suspense, useState } from 'react';
import { useSearchParams } from 'next/navigation';
import { Button, Card, Textarea } from '@engage/ui';
import { api } from '@/lib/client';

function Survey() {
  const q = useSearchParams();
  const [score, setScore] = useState(0);
  const [comment, setComment] = useState('');
  const [state, setState] = useState<'idle' | 'done' | 'error'>('idle');
  async function submit() {
    try { await api('/api/csat', { method: 'POST', json: { conversationId: q.get('c'), token: q.get('t'), score, comment } }); setState('done'); } catch { setState('error'); }
  }
  return (
    <main className="flex min-h-screen items-center justify-center p-4">
      <Card className="w-full max-w-sm text-center">
        {state === 'done' ? <p>Thank you for your feedback!</p> : <>
          <h1 className="mb-3 text-lg font-semibold">How was your support experience?</h1>
          <div role="radiogroup" aria-label="Rating" className="mb-3 flex justify-center gap-1">
            {[1, 2, 3, 4, 5].map((n) => <button key={n} role="radio" aria-checked={score === n} aria-label={`${n} star${n > 1 ? 's' : ''}`} onClick={() => setScore(n)} className={`text-3xl ${n <= score ? 'text-amber-500' : 'text-slate-300'}`}>★</button>)}
          </div>
          <Textarea rows={3} placeholder="Anything to add? (optional)" value={comment} onChange={(e) => setComment(e.target.value)} />
          {state === 'error' && <p role="alert" className="mt-2 text-sm text-red-600">This link is invalid or already used.</p>}
          <Button className="mt-3 w-full" disabled={!score} onClick={submit}>Submit</Button>
        </>}
      </Card>
    </main>
  );
}
export default function Page() { return <Suspense><Survey /></Suspense>; }
