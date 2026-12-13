import { describe, it, expect } from 'vitest';
import { encryptSecret, decryptSecret, maskSecret } from '../secrets';

describe('secrets vault', () => {
  const key = '0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef';
  it('round-trips AES-256-GCM and masks hint without exposing plaintext', () => {
    const raw = 'sk-proj-secret1234567890abcd';
    const enc = encryptSecret(raw, key);
    expect(enc).not.toContain(raw);
    expect(decryptSecret(enc, key)).toBe(raw);
    expect(maskSecret(raw)).toBe('sk-...abcd');
  });
  it('rejects tampered ciphertext and wrong key length', () => {
    const enc = Buffer.from(encryptSecret('hello-world-secret', key), 'base64');
    enc[enc.length - 1]! ^= 1;
    expect(() => decryptSecret(enc.toString('base64'), key)).toThrow();
    expect(() => encryptSecret('x', 'abcd')).toThrow(/32 bytes/);
  });
});
