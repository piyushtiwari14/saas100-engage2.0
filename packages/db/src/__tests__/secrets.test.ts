import { describe, it, expect, vi, afterEach } from 'vitest';
import {
  encryptSecret,
  decryptSecret,
  maskSecret,
  upsertWorkspaceSecret,
  listWorkspaceSecretHints,
  getWorkspaceSecretPlaintext,
} from '../secrets';
import { db } from '../client';

describe('secrets vault', () => {
  const key = '0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef';
  const originalEnvKey = process.env.ENCRYPTION_KEY;

  afterEach(() => {
    vi.restoreAllMocks();
    if (originalEnvKey === undefined) {
      delete process.env.ENCRYPTION_KEY;
    } else {
      process.env.ENCRYPTION_KEY = originalEnvKey;
    }
  });

  it('round-trips AES-256-GCM and masks hint without exposing plaintext', () => {
    const raw = 'sk-proj-secret1234567890abcd';
    const enc = encryptSecret(raw, key);
    expect(enc).not.toContain(raw);
    expect(decryptSecret(enc, key)).toBe(raw);
    expect(maskSecret(raw)).toBe('sk-...abcd');
    expect(maskSecret('short')).toBe('****');
  });

  it('uses a random IV for each encryption', () => {
    const raw = 'sk-proj-secret1234567890abcd';
    expect(encryptSecret(raw, key)).not.toBe(encryptSecret(raw, key));
  });

  it('rejects tampered ciphertext, truncated payload, and invalid keys', () => {
    const enc = Buffer.from(encryptSecret('hello-world-secret', key), 'base64');
    enc[enc.length - 1]! ^= 1;
    expect(() => decryptSecret(enc.toString('base64'), key)).toThrow();
    expect(() => decryptSecret(Buffer.from('short').toString('base64'), key)).toThrow();
    expect(() => encryptSecret('x', 'abcd')).toThrow(/32 bytes/);
    expect(() => encryptSecret('x', 'z'.repeat(64))).toThrow(/32 bytes/);
  });

  it('listWorkspaceSecretHints excludes ciphertext and returns only hint metadata', async () => {
    const rows = [
      { id: 'sec-1', provider: 'openai', keyName: 'api_key', hint: 'sk-...abcd' },
    ];
    const whereMock = vi.fn().mockResolvedValue(rows);
    const fromMock = vi.fn().mockReturnValue({ where: whereMock });
    const selectSpy = vi.spyOn(db, 'select').mockReturnValue({ from: fromMock } as never);

    const result = await listWorkspaceSecretHints('ws-1');

    expect(selectSpy).toHaveBeenCalledTimes(1);
    const selectedFields = selectSpy.mock.calls[0]?.[0] as Record<string, unknown>;
    expect(Object.keys(selectedFields).sort()).toEqual(['hint', 'id', 'keyName', 'provider']);
    expect(selectedFields).not.toHaveProperty('ciphertext');
    expect(selectedFields).not.toHaveProperty('encryptedValue');
    expect(result).toEqual(rows);
  });

  it('upsertWorkspaceSecret encrypts with ENCRYPTION_KEY and getWorkspaceSecretPlaintext decrypts it', async () => {
    process.env.ENCRYPTION_KEY = key;
    const raw = 'sk-proj-secret1234567890abcd';

    const returningMock = vi.fn().mockResolvedValue([{ id: 'sec-1', hint: 'sk-...abcd' }]);
    const onConflictMock = vi.fn().mockReturnValue({ returning: returningMock });
    const valuesMock = vi.fn().mockReturnValue({ onConflictDoUpdate: onConflictMock });
    vi.spyOn(db, 'insert').mockReturnValue({ values: valuesMock } as never);

    const upserted = await upsertWorkspaceSecret('ws-1', 'openai', 'api_key', raw);
    expect(upserted).toEqual({ id: 'sec-1', hint: 'sk-...abcd' });

    const insertedValues = valuesMock.mock.calls[0]?.[0] as { ciphertext: string; hint: string };
    expect(insertedValues.hint).toBe('sk-...abcd');
    expect(insertedValues.ciphertext).not.toContain(raw);
    expect(decryptSecret(insertedValues.ciphertext, key)).toBe(raw);

    const whereMock = vi
      .fn()
      .mockResolvedValueOnce([{ ciphertext: insertedValues.ciphertext }])
      .mockResolvedValueOnce([]);
    const fromMock = vi.fn().mockReturnValue({ where: whereMock });
    vi.spyOn(db, 'select').mockReturnValue({ from: fromMock } as never);

    await expect(getWorkspaceSecretPlaintext('ws-1', 'openai', 'api_key')).resolves.toBe(raw);
    await expect(getWorkspaceSecretPlaintext('ws-1', 'openai', 'missing')).resolves.toBeNull();
  });
});
