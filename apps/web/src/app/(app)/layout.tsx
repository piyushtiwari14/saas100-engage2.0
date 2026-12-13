import { cookies } from 'next/headers';
import { redirect } from 'next/navigation';
import { authSecret, SESSION_COOKIE } from '@/lib/auth/session';
import { verifySession } from '@/lib/auth/token';
import { Shell } from './Shell';

export const dynamic = 'force-dynamic';

export default async function AppLayout({ children }: { children: React.ReactNode }) {
  const s = verifySession((await cookies()).get(SESSION_COOKIE)?.value, authSecret());
  if (!s) redirect('/login');
  return <Shell email={s.email}>{children}</Shell>;
}
