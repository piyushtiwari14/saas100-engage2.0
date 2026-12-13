import { cookies, headers } from 'next/headers';
import { and, eq } from 'drizzle-orm';
import { db, organizationMembers, workspaceMembers, workspaces } from '@engage/db';
import { HttpError } from '../http';
import { canPerformAction, resolveEffectiveWorkspaceRole, roleAtLeast, type Action, type WsRole } from './rbac';
import { signSession, verifySession } from './token';

export const SESSION_COOKIE = 'engage_session';
export const WS_COOKIE = 'engage_ws';

export function authSecret(): string {
  const s = process.env.AUTH_SECRET;
  if (!s || s.length < 16) throw new Error('AUTH_SECRET must be set (>=16 chars)');
  return s;
}

export async function setSessionCookie(userId: string, email: string) {
  (await cookies()).set(SESSION_COOKIE, signSession({ userId, email }, authSecret()), {
    httpOnly: true, sameSite: 'lax', secure: process.env.NODE_ENV === 'production', path: '/', maxAge: 7 * 86400,
  });
}

export async function requireSession(): Promise<{ userId: string; email: string }> {
  const p = verifySession((await cookies()).get(SESSION_COOKIE)?.value, authSecret());
  if (!p) throw new HttpError(401, 'Not authenticated');
  return { userId: p.userId, email: p.email };
}

/**
 * Throws 403 before any tenant data is touched when the user has no effective role in the workspace.
 * An unknown workspace id yields the same 403 so ids cannot be probed.
 */
export async function requireWorkspaceAccess(userId: string, workspaceId: string, minRole: WsRole = 'ws_viewer') {
  if (!/^[0-9a-f-]{36}$/i.test(workspaceId)) throw new HttpError(403, 'Forbidden');
  const [ws] = await db.select({ orgId: workspaces.organizationId }).from(workspaces).where(eq(workspaces.id, workspaceId));
  if (!ws) throw new HttpError(403, 'Forbidden');
  const [om] = await db.select({ role: organizationMembers.role }).from(organizationMembers)
    .where(and(eq(organizationMembers.organizationId, ws.orgId), eq(organizationMembers.userId, userId)));
  const [wm] = await db.select({ role: workspaceMembers.role }).from(workspaceMembers)
    .where(and(eq(workspaceMembers.workspaceId, workspaceId), eq(workspaceMembers.userId, userId)));
  const role = resolveEffectiveWorkspaceRole({ orgRole: om?.role ?? null, wsRole: wm?.role ?? null });
  if (!role || !roleAtLeast(role, minRole)) throw new HttpError(403, 'Forbidden');
  return { orgId: ws.orgId, workspaceId, role };
}

/** Standard API context: session + active workspace (x-workspace-id header, else cookie) verified against membership. */
export async function workspaceContext(action: Action = 'read', minRole: WsRole = 'ws_viewer') {
  const { userId, email } = await requireSession();
  const wsId = (await headers()).get('x-workspace-id') ?? (await cookies()).get(WS_COOKIE)?.value;
  if (!wsId) throw new HttpError(400, 'No active workspace');
  const access = await requireWorkspaceAccess(userId, wsId, minRole);
  if (!canPerformAction(access.role, action)) throw new HttpError(403, 'Forbidden');
  return { userId, email, ...access };
}
