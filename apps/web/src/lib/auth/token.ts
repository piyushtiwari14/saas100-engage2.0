import { createHmac, timingSafeEqual, scrypt, randomBytes } from 'node:crypto';

const b64u = (b: Buffer | string) => Buffer.from(b).toString('base64url');
const sign = (data: string, secret: string) => createHmac('sha256', secret).update(data).digest('base64url');

export interface SessionPayload { userId: string; email: string; exp: number }

export function signSession(p: Omit<SessionPayload, 'exp'>, secret: string, ttlSeconds = 7 * 86400, now = Date.now()): string {
  const body = b64u(JSON.stringify({ ...p, exp: Math.floor(now / 1000) + ttlSeconds }));
  return `${body}.${sign(body, secret)}`;
}

export function verifySession(token: string | undefined, secret: string, now = Date.now()): SessionPayload | null {
  if (!token) return null;
  const [body, mac] = token.split('.');
  if (!body || !mac) return null;
  const a = Buffer.from(sign(body, secret));
  const b = Buffer.from(mac);
  if (a.length !== b.length || !timingSafeEqual(a, b)) return null;
  try {
    const p = JSON.parse(Buffer.from(body, 'base64url').toString()) as SessionPayload;
    return p.exp * 1000 > now ? p : null;
  } catch { return null; }
}

const scryptAsync = (pw: string, salt: Buffer) =>
  new Promise<Buffer>((res, rej) => scrypt(pw, salt, 64, (e, k) => (e ? rej(e) : res(k))));

export async function hashPassword(pw: string): Promise<string> {
  const salt = randomBytes(16);
  return `${salt.toString('hex')}:${(await scryptAsync(pw, salt)).toString('hex')}`;
}

export async function verifyPassword(pw: string, stored: string | null): Promise<boolean> {
  if (!stored) return false;
  const [s, h] = stored.split(':');
  if (!s || !h) return false;
  const expected = Buffer.from(h, 'hex');
  const got = await scryptAsync(pw, Buffer.from(s, 'hex'));
  return got.length === expected.length && timingSafeEqual(got, expected);
}
