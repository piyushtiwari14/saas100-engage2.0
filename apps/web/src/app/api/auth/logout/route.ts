import { cookies } from 'next/headers';
import { SESSION_COOKIE, WS_COOKIE } from '@/lib/auth/session';
import { handle, json } from '@/lib/http';

export const POST = handle(async () => {
  const c = await cookies();
  c.delete(SESSION_COOKIE);
  c.delete(WS_COOKIE);
  return json({ ok: true });
});
