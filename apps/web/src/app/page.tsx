import { redirect } from 'next/navigation';
import { cookies } from 'next/headers';
import { SESSION_COOKIE } from '@/lib/auth/session';

export default async function HomePage() {
  const token = (await cookies()).get(SESSION_COOKIE)?.value;
  redirect(token ? '/inbox' : '/login');
}
