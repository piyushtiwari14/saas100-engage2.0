import { signSession, verifySession } from './auth/token';
import { authSecret } from './auth/session';

// Separate key derivation so an invite token can never be used as a session cookie.
const key = () => `${authSecret()}:invite`;
export const makeInviteToken = (userId: string, email: string) => signSession({ userId, email }, key(), 7 * 86400);
export const readInviteToken = (t: string) => verifySession(t, key());

// OAuth state for the Google Business Profile connect flow: binds workspace + user, expires in 10 min.
const gmbKey = () => `${authSecret()}:gmb`;
export const makeGmbState = (workspaceId: string, userId: string) => signSession({ userId: workspaceId, email: userId }, gmbKey(), 600);
export function readGmbState(t: string): { workspaceId: string; userId: string } | null {
  const p = verifySession(t, gmbKey());
  return p ? { workspaceId: p.userId, userId: p.email } : null;
}
