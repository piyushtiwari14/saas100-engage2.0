import { eq } from 'drizzle-orm';
import { cookies } from 'next/headers';
import { db, users, workspaces, organizationMembers } from '@engage/db';
import { setSessionCookie, WS_COOKIE } from '@/lib/auth/session';
import { verifyPassword } from '@/lib/auth/token';
import { body, handle, HttpError, json } from '@/lib/http';

export const POST = handle(async (req: Request) => {
  const { email, password } = await body<{ email?: string; password?: string }>(req);
  const [u] = await db.select().from(users).where(eq(users.email, (email ?? '').trim().toLowerCase()));
  // Always run a hash comparison path so timing does not reveal account existence.
  const ok = await verifyPassword(password ?? '', u?.passwordHash ?? null);
  if (!u || !ok) throw new HttpError(401, 'Invalid email or password');
  await setSessionCookie(u.id, u.email);

  const [first] = await db
    .select({ id: workspaces.id })
    .from(organizationMembers)
    .innerJoin(workspaces, eq(workspaces.organizationId, organizationMembers.organizationId))
    .where(eq(organizationMembers.userId, u.id))
    .limit(1);
  if (first) (await cookies()).set(WS_COOKIE, first.id, { httpOnly: true, sameSite: 'lax', path: '/' });
  return json({ ok: true, workspaceId: first?.id ?? null });
});
