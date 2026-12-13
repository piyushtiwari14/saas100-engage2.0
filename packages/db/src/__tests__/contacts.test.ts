import { describe, it, expect } from 'vitest';
import { normalizeIdentityKey } from '../crm/contacts';

describe('contact identity normalization', () => {
  it('normalizes email lowercase and strips whitespace on phone', () => {
    expect(normalizeIdentityKey('email', ' User@Example.COM ')).toBe('user@example.com');
    expect(normalizeIdentityKey('whatsapp', '+1 (555) 123-4567')).toBe('+15551234567');
  });
  it('keeps other channel ids verbatim (trimmed)', () => {
    expect(normalizeIdentityKey('livechat', ' Visitor-Abc ')).toBe('Visitor-Abc');
  });
});
