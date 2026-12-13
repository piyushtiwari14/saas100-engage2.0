import { eq, isNull, and } from 'drizzle-orm';
import { db, users } from '@engage/db';
import { setSessionCookie } from '@/lib/auth/session';
import { hashPassword } from '@/lib/auth/token';
import { readInviteToken } from '@/lib/invite';
import { body, handle, HttpError, json } from '@/lib/http';

export const POST = handle(async (req: Request) => {
  const { token, password, name } = await body<{ token?: string; password?: string; name?: string }>(req);
  const p = token ? readInviteToken(token) : null;
  if (!p) throw new HttpError(400, 'Invite link is invalid or expired');
  if (!password || password.length < 8) throw new HttpError(400, 'Password must be at least 8 characters');
  // Only an account that has no password yet can be claimed: the invite is single-use.
  const r = await db.update(users).set({ passwordHash: await hashPassword(password), ...(name?.trim() ? { name: name.trim() } : {}) })
    .where(and(eq(users.id, p.userId), isNull(users.passwordHash))).returning({ id: users.id, email: users.email });
  if (!r.length) throw new HttpError(409, 'Invite already used');
  await setSessionCookie(r[0]!.id, r[0]!.email);
  return json({ ok: true });
});
