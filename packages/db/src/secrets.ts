import { createCipheriv, createDecipheriv, randomBytes } from 'node:crypto';
import { and, eq } from 'drizzle-orm';
import { db } from './client';
import { workspaceSecrets } from './schema';

function keyBuf(keyHex: string): Buffer {
  if (!/^[0-9a-fA-F]{64}$/.test(keyHex)) {
    throw new Error('ENCRYPTION_KEY must be 32 bytes (64 hex chars)');
  }
  return Buffer.from(keyHex, 'hex');
}

/** AES-256-GCM. Output: base64(iv[12] | tag[16] | ciphertext). */
export function encryptSecret(plaintext: string, keyHex: string): string {
  const iv = randomBytes(12);
  const c = createCipheriv('aes-256-gcm', keyBuf(keyHex), iv);
  const ct = Buffer.concat([c.update(plaintext, 'utf8'), c.final()]);
  return Buffer.concat([iv, c.getAuthTag(), ct]).toString('base64');
}

export function decryptSecret(ciphertext: string, keyHex: string): string {
  const raw = Buffer.from(ciphertext, 'base64');
  if (raw.length < 28) {
    throw new Error('Invalid ciphertext payload');
  }
  const d = createDecipheriv('aes-256-gcm', keyBuf(keyHex), raw.subarray(0, 12));
  d.setAuthTag(raw.subarray(12, 28));
  return Buffer.concat([d.update(raw.subarray(28)), d.final()]).toString('utf8');
}

export function maskSecret(plaintext: string): string {
  if (plaintext.length <= 8) return '****';
  return `${plaintext.slice(0, 3)}...${plaintext.slice(-4)}`;
}

function envKey(): string {
  const k = process.env.ENCRYPTION_KEY;
  if (!k) throw new Error('ENCRYPTION_KEY is not set');
  return k;
}

export async function upsertWorkspaceSecret(
  workspaceId: string,
  provider: string,
  keyName: string,
  plaintext: string,
): Promise<{ id: string; hint: string }> {
  const ciphertext = encryptSecret(plaintext, envKey());
  const hint = maskSecret(plaintext);
  const [row] = await db
    .insert(workspaceSecrets)
    .values({ workspaceId, provider, keyName, ciphertext, hint })
    .onConflictDoUpdate({
      target: [workspaceSecrets.workspaceId, workspaceSecrets.provider, workspaceSecrets.keyName],
      set: { ciphertext, hint, updatedAt: new Date() },
    })
    .returning({ id: workspaceSecrets.id, hint: workspaceSecrets.hint });
  if (!row) {
    throw new Error('Failed to upsert workspace secret');
  }
  return row;
}

/** Safe for API responses: never selects ciphertext. */
export async function listWorkspaceSecretHints(workspaceId: string) {
  return db
    .select({
      id: workspaceSecrets.id,
      provider: workspaceSecrets.provider,
      keyName: workspaceSecrets.keyName,
      hint: workspaceSecrets.hint,
    })
    .from(workspaceSecrets)
    .where(eq(workspaceSecrets.workspaceId, workspaceId));
}

/** Server-side only (web handlers / worker jobs). Returns null when no BYOK key is set. */
export async function getWorkspaceSecretPlaintext(
  workspaceId: string,
  provider: string,
  keyName: string,
): Promise<string | null> {
  const [row] = await db
    .select({ ciphertext: workspaceSecrets.ciphertext })
    .from(workspaceSecrets)
    .where(
      and(
        eq(workspaceSecrets.workspaceId, workspaceId),
        eq(workspaceSecrets.provider, provider),
        eq(workspaceSecrets.keyName, keyName),
      ),
    );
  return row ? decryptSecret(row.ciphertext, envKey()) : null;
}
