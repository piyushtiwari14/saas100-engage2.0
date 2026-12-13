import { and, eq } from 'drizzle-orm';
import { db, organizationMembers, QuotaExceededError, users, withQuota, workspaceMembers } from '@engage/db';
import { sendEmail } from '@engage/channels';
import { workspaceContext } from '@/lib/auth/session';
import { makeInviteToken } from '@/lib/invite';
import { body, handle, HttpError, json } from '@/lib/http';

export const GET = handle(async () => {
  const { workspaceId, orgId } = await workspaceContext('manage_workspace', 'ws_admin');
  const orgMembers = await db.select({ userId: users.id, email: users.email, name: users.name, orgRole: organizationMembers.role, pending: users.passwordHash })
    .from(organizationMembers).innerJoin(users, eq(users.id, organizationMembers.userId)).where(eq(organizationMembers.organizationId, orgId));
  const wsRoles = await db.select({ userId: workspaceMembers.userId, role: workspaceMembers.role }).from(workspaceMembers).where(eq(workspaceMembers.workspaceId, workspaceId));
  return json({ members: orgMembers.map((m) => ({ userId: m.userId, email: m.email, name: m.name, orgRole: m.orgRole, wsRole: wsRoles.find((r) => r.userId === m.userId)?.role ?? null, invitePending: !m.pending })) });
});

/** POST {email, wsRole, orgRole?}: add (or invite) a member. Consumes a seat when they are new to the org; hard-blocked at the plan limit. */
export const POST = handle(async (req: Request) => {
  const { workspaceId, orgId, userId: actor } = await workspaceContext('manage_workspace', 'ws_admin');
  const b = await body<{ email?: string; wsRole?: string; orgRole?: string }>(req);
  const email = b.email?.trim().toLowerCase();
  if (!email || !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) throw new HttpError(400, 'Valid email required');
  const wsRole = (b.wsRole ?? 'ws_agent') as 'ws_admin' | 'ws_agent' | 'ws_viewer';
  if (!['ws_admin', 'ws_agent', 'ws_viewer'].includes(wsRole)) throw new HttpError(400, 'bad wsRole');
  const orgRole = (b.orgRole ?? 'org_member') as 'org_admin' | 'org_member';
  if (!['org_admin', 'org_member'].includes(orgRole)) throw new HttpError(400, 'bad orgRole');

  // Only org owners/admins may add people (workspace admins alone may not widen org access).
  const [me] = await db.select({ role: organizationMembers.role }).from(organizationMembers).where(and(eq(organizationMembers.organizationId, orgId), eq(organizationMembers.userId, actor)));
  if (!me || me.role === 'org_member') throw new HttpError(403, 'Only organization admins can add members');

  try {
    const result = await withQuota(orgId, 'seats', 0, async (tx) => {
      let [u] = await tx.select().from(users).where(eq(users.email, email));
      const created = !u;
      if (!u) [u] = await tx.insert(users).values({ email }).returning();
      const [inOrg] = await tx.select({ id: organizationMembers.id }).from(organizationMembers).where(and(eq(organizationMembers.organizationId, orgId), eq(organizationMembers.userId, u!.id)));
      if (!inOrg) {
        // Seat check inside the same locked transaction (amount 1 for the new seat).
        const { assertQuotaAvailable } = await import('@engage/db');
        const q = await assertQuotaAvailable(orgId, 'seats', 1, tx);
        if (!q.allowed) throw new QuotaExceededError('seats');
        await tx.insert(organizationMembers).values({ organizationId: orgId, userId: u!.id, role: orgRole });
      }
      await tx.insert(workspaceMembers).values({ workspaceId, userId: u!.id, role: wsRole }).onConflictDoUpdate({ target: [workspaceMembers.workspaceId, workspaceMembers.userId], set: { role: wsRole } });
      return { user: u!, created };
    });
    let inviteUrl: string | null = null;
    if (!result.user.passwordHash) {
      inviteUrl = `${process.env.APP_URL ?? new URL(req.url).origin}/accept-invite?token=${makeInviteToken(result.user.id, email)}`;
      await sendEmail(workspaceId, email, 'You have been invited', `Accept your invite: ${inviteUrl}`).catch(() => {}); // best effort; link is also returned to the admin
    }
    return json({ userId: result.user.id, inviteUrl }, 201);
  } catch (e) {
    if (e instanceof QuotaExceededError) throw new HttpError(403, 'Seat limit reached for your plan. Upgrade to add more members.');
    throw e;
  }
});

/** DELETE ?userId=…&org=1: remove from this workspace (and from the organization when org=1). Owners cannot be removed. */
export const DELETE = handle(async (req: Request) => {
  const { workspaceId, orgId, userId: actor } = await workspaceContext('manage_workspace', 'ws_admin');
  const u = new URL(req.url);
  const target = u.searchParams.get('userId');
  if (!target) throw new HttpError(400, 'userId required');
  const [tm] = await db.select({ role: organizationMembers.role }).from(organizationMembers).where(and(eq(organizationMembers.organizationId, orgId), eq(organizationMembers.userId, target)));
  if (tm?.role === 'org_owner') throw new HttpError(403, 'Cannot remove an organization owner');
  if (target === actor && u.searchParams.get('org') === '1') throw new HttpError(400, 'Cannot remove yourself');
  await db.delete(workspaceMembers).where(and(eq(workspaceMembers.workspaceId, workspaceId), eq(workspaceMembers.userId, target)));
  if (u.searchParams.get('org') === '1') await db.delete(organizationMembers).where(and(eq(organizationMembers.organizationId, orgId), eq(organizationMembers.userId, target)));
  return json({ ok: true });
});
