import { and, eq, inArray, or } from 'drizzle-orm';
import { cookies } from 'next/headers';
import { db, organizationMembers, QuotaExceededError, withQuota, workspaceMembers, workspaces } from '@engage/db';
import { requireSession, WS_COOKIE } from '@/lib/auth/session';
import { body, handle, HttpError, json } from '@/lib/http';

export const GET = handle(async () => {
  const { userId } = await requireSession();
  const orgs = await db.select({ orgId: organizationMembers.organizationId, role: organizationMembers.role }).from(organizationMembers).where(eq(organizationMembers.userId, userId));
  const adminOrgs = orgs.filter((o) => o.role !== 'org_member').map((o) => o.orgId);
  const explicit = await db.select({ id: workspaceMembers.workspaceId }).from(workspaceMembers).where(eq(workspaceMembers.userId, userId));
  const conds = [
    adminOrgs.length ? inArray(workspaces.organizationId, adminOrgs) : undefined,
    explicit.length ? inArray(workspaces.id, explicit.map((e) => e.id)) : undefined,
  ].filter(Boolean) as any[];
  const rows = conds.length ? await db.select().from(workspaces).where(or(...conds)) : [];
  return json({ workspaces: rows, activeId: (await cookies()).get(WS_COOKIE)?.value ?? null });
});

/** POST {name, organizationId?}: create a client workspace (org_owner/org_admin only), hard-blocked at plan limit. */
export const POST = handle(async (req: Request) => {
  const { userId } = await requireSession();
  const { name, organizationId } = await body<{ name?: string; organizationId?: string }>(req);
  if (!name?.trim()) throw new HttpError(400, 'name required');
  const mems = await db.select().from(organizationMembers).where(and(eq(organizationMembers.userId, userId), organizationId ? eq(organizationMembers.organizationId, organizationId) : undefined));
  const mem = mems.find((m) => m.role !== 'org_member');
  if (!mem) throw new HttpError(403, 'Forbidden');
  const slug = `${name.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 40) || 'ws'}-${Math.random().toString(36).slice(2, 7)}`;
  try {
    // Quota check + insert under the subscription row lock: concurrent creates cannot exceed the limit.
    const ws = await withQuota(mem.organizationId, 'workspaces', 1, async (tx) => {
      const [w] = await tx.insert(workspaces).values({ organizationId: mem.organizationId, name: name.trim(), slug }).returning();
      await tx.insert(workspaceMembers).values({ workspaceId: w!.id, userId, role: 'ws_admin' });
      return w!;
    });
    return json({ workspace: ws }, 201);
  } catch (e) {
    if (e instanceof QuotaExceededError) throw new HttpError(403, 'Workspace limit reached for your plan. Upgrade to add more.');
    throw e;
  }
});

/** PUT {workspaceId}: switch active workspace (verified against membership). */
export const PUT = handle(async (req: Request) => {
  const { userId } = await requireSession();
  const { workspaceId } = await body<{ workspaceId?: string }>(req);
  const { requireWorkspaceAccess } = await import('@/lib/auth/session');
  await requireWorkspaceAccess(userId, workspaceId ?? '');
  (await cookies()).set(WS_COOKIE, workspaceId!, { httpOnly: true, sameSite: 'lax', path: '/' });
  return json({ ok: true });
});
