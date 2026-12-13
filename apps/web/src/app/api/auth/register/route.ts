import { eq } from 'drizzle-orm';
import { db, organizationMembers, organizations, subscriptions, users, workspaceMembers, workspaces } from '@engage/db';
import { setSessionCookie, WS_COOKIE } from '@/lib/auth/session';
import { hashPassword } from '@/lib/auth/token';
import { body, handle, HttpError, json } from '@/lib/http';
import { cookies } from 'next/headers';

const slugify = (s: string) => s.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 40) || 'workspace';

export const POST = handle(async (req: Request) => {
  const { email, password, name, organizationName } = await body<{ email?: string; password?: string; name?: string; organizationName?: string }>(req);
  const mail = email?.trim().toLowerCase();
  if (!mail || !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(mail)) throw new HttpError(400, 'Valid email required');
  if (!password || password.length < 8) throw new HttpError(400, 'Password must be at least 8 characters');

  const [exists] = await db.select({ id: users.id }).from(users).where(eq(users.email, mail));
  if (exists) throw new HttpError(409, 'Email already registered');

  const orgName = organizationName?.trim() || `${name?.trim() || mail.split('@')[0]}'s Agency`;
  const passwordHash = await hashPassword(password);
  const result = await db.transaction(async (tx) => {
    const [u] = await tx.insert(users).values({ email: mail, name: name?.trim() || null, passwordHash }).returning({ id: users.id });
    const [o] = await tx.insert(organizations).values({ name: orgName }).returning({ id: organizations.id });
    await tx.insert(organizationMembers).values({ organizationId: o!.id, userId: u!.id, role: 'org_owner' });
    await tx.insert(subscriptions).values({ organizationId: o!.id });
    const slug = `${slugify(orgName)}-${Math.random().toString(36).slice(2, 7)}`;
    const [w] = await tx.insert(workspaces).values({ organizationId: o!.id, name: 'My First Workspace', slug }).returning({ id: workspaces.id });
    await tx.insert(workspaceMembers).values({ workspaceId: w!.id, userId: u!.id, role: 'ws_admin' });
    return { userId: u!.id, workspaceId: w!.id };
  }).catch((e) => {
    if (String(e?.code) === '23505') throw new HttpError(409, 'Email already registered'); // concurrent signup
    throw e;
  });

  await setSessionCookie(result.userId, mail);
  (await cookies()).set(WS_COOKIE, result.workspaceId, { httpOnly: true, sameSite: 'lax', path: '/' });
  return json({ ok: true, workspaceId: result.workspaceId }, 201);
});
