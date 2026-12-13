import { signSession, verifySession } from './auth/token';
import { authSecret } from './auth/session';

// Separate key derivation so an invite token can never be used as a session cookie.
const key = () => `${authSecret()}:invite`;
export const makeInviteToken = (userId: string, email: string) => signSession({ userId, email }, key(), 7 * 86400);
export const readInviteToken = (t: string) => verifySession(t, key());
