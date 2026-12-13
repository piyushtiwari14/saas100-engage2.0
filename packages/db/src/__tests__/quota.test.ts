import { describe, it, expect } from 'vitest';
import { evaluateQuotaPolicy } from '../billing/quota';

describe('hybrid quota policy', () => {
  it('hard-blocks seats and workspaces at limit', () => {
    expect(evaluateQuotaPolicy('seats', { used: 5, limit: 5, allowOverage: false }, 1)).toEqual({
      allowed: false, warningThresholdReached: true, meteredOverage: false,
    });
  });
  it('ignores allowOverage for hard-block resources', () => {
    expect(evaluateQuotaPolicy('workspaces', { used: 1, limit: 1, allowOverage: true }, 1).allowed).toBe(false);
  });
  it('allows metered overage for whatsapp_messages when configured', () => {
    expect(evaluateQuotaPolicy('whatsapp_messages', { used: 1000, limit: 1000, allowOverage: true }, 50)).toEqual({
      allowed: true, warningThresholdReached: true, meteredOverage: true,
    });
  });
  it('flags warning at 80% and hard-blocks ai_credits at 100%', () => {
    expect(evaluateQuotaPolicy('ai_credits', { used: 800, limit: 1000, allowOverage: false }, 1).warningThresholdReached).toBe(true);
    expect(evaluateQuotaPolicy('ai_credits', { used: 1000, limit: 1000, allowOverage: false }, 1).allowed).toBe(false);
  });
  it('allows exactly reaching the limit', () => {
    expect(evaluateQuotaPolicy('seats', { used: 4, limit: 5, allowOverage: false }, 1).allowed).toBe(true);
  });
});
