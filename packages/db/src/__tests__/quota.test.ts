import { describe, it, expect, vi, afterEach } from 'vitest';
import {
  evaluateQuotaPolicy,
  assertQuotaAvailable,
  withQuota,
  QuotaExceededError,
} from '../billing/quota';
import { recordUsageEvent } from '../billing/usage';
import { db } from '../client';

describe('hybrid quota policy', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('hard-blocks seats and workspaces at limit', () => {
    expect(evaluateQuotaPolicy('seats', { used: 5, limit: 5, allowOverage: false }, 1)).toEqual({
      allowed: false, warningThresholdReached: true, meteredOverage: false,
    });
  });

  it('ignores allowOverage for hard-block resources', () => {
    expect(evaluateQuotaPolicy('workspaces', { used: 1, limit: 1, allowOverage: true }, 1).allowed).toBe(false);
  });

  it('allows metered overage for whatsapp_messages and storage_bytes when configured', () => {
    expect(evaluateQuotaPolicy('whatsapp_messages', { used: 1000, limit: 1000, allowOverage: true }, 50)).toEqual({
      allowed: true, warningThresholdReached: true, meteredOverage: true,
    });
    expect(evaluateQuotaPolicy('storage_bytes', { used: 100, limit: 100, allowOverage: true }, 20)).toEqual({
      allowed: true, warningThresholdReached: true, meteredOverage: true,
    });
    expect(evaluateQuotaPolicy('storage_bytes', { used: 100, limit: 100, allowOverage: false }, 20).allowed).toBe(false);
  });

  it('flags warning at 80% by default and respects custom warningThresholdPct', () => {
    expect(evaluateQuotaPolicy('ai_credits', { used: 800, limit: 1000, allowOverage: false }, 1).warningThresholdReached).toBe(true);
    expect(evaluateQuotaPolicy('ai_credits', { used: 1000, limit: 1000, allowOverage: false }, 1).allowed).toBe(false);
    expect(
      evaluateQuotaPolicy('ai_credits', { used: 800, limit: 1000, allowOverage: false, warningThresholdPct: 90 }, 50)
        .warningThresholdReached,
    ).toBe(false);
    expect(
      evaluateQuotaPolicy('ai_credits', { used: 850, limit: 1000, allowOverage: false, warningThresholdPct: 90 }, 50)
        .warningThresholdReached,
    ).toBe(true);
  });

  it('allows exactly reaching the limit', () => {
    expect(evaluateQuotaPolicy('seats', { used: 4, limit: 5, allowOverage: false }, 1).allowed).toBe(true);
  });

  it('assertQuotaAvailable runs inside a transaction with FOR UPDATE row locking', async () => {
    const forMock = vi.fn().mockResolvedValue([
      { limits: { seats: { limit: 5, allowOverage: false } } },
    ]);
    const subWhereMock = vi.fn().mockReturnValue({ for: forMock });
    const subFromMock = vi.fn().mockReturnValue({ where: subWhereMock });

    const countWhereMock = vi.fn().mockResolvedValue([{ n: 4 }]);
    const countFromMock = vi.fn().mockReturnValue({ where: countWhereMock });

    const selectMock = vi
      .fn()
      .mockReturnValueOnce({ from: subFromMock })
      .mockReturnValueOnce({ from: countFromMock });

    const fakeTx = { select: selectMock } as unknown as Parameters<
      Parameters<typeof db.transaction>[0]
    >[0];

    const txSpy = vi
      .spyOn(db, 'transaction')
      .mockImplementation(async (callback) => callback(fakeTx));

    const result = await assertQuotaAvailable('org-1', 'seats', 1);

    expect(txSpy).toHaveBeenCalledTimes(1);
    expect(forMock).toHaveBeenCalledWith('update');
    expect(result).toEqual({
      allowed: true,
      warningThresholdReached: true,
      meteredOverage: false,
    });
  });

  it('withQuota blocks and throws QuotaExceededError when hard limit is reached', async () => {
    const forMock = vi.fn().mockResolvedValue([
      { limits: { workspaces: { limit: 1, allowOverage: false } } },
    ]);
    const subWhereMock = vi.fn().mockReturnValue({ for: forMock });
    const subFromMock = vi.fn().mockReturnValue({ where: subWhereMock });

    const countWhereMock = vi.fn().mockResolvedValue([{ n: 1 }]);
    const countFromMock = vi.fn().mockReturnValue({ where: countWhereMock });

    const selectMock = vi
      .fn()
      .mockReturnValueOnce({ from: subFromMock })
      .mockReturnValueOnce({ from: countFromMock });

    const fakeTx = { select: selectMock } as unknown as Parameters<
      Parameters<typeof db.transaction>[0]
    >[0];

    vi.spyOn(db, 'transaction').mockImplementation(async (callback) => callback(fakeTx));
    const fn = vi.fn();

    await expect(withQuota('org-1', 'workspaces', 1, fn)).rejects.toBeInstanceOf(QuotaExceededError);
    expect(forMock).toHaveBeenCalledWith('update');
    expect(fn).not.toHaveBeenCalled();
  });

  it('recordUsageEvent persists platform and byok usage events', async () => {
    const valuesMock = vi.fn().mockResolvedValue(undefined);
    const insertSpy = vi.spyOn(db, 'insert').mockReturnValue({ values: valuesMock } as never);

    await recordUsageEvent({
      orgId: 'org-1',
      workspaceId: 'ws-1',
      resource: 'ai_credits',
      quantity: 25,
      fundingSource: 'byok',
    });

    expect(insertSpy).toHaveBeenCalledTimes(1);
    expect(valuesMock).toHaveBeenCalledWith({
      organizationId: 'org-1',
      workspaceId: 'ws-1',
      resource: 'ai_credits',
      quantity: 25,
      fundingSource: 'byok',
    });
  });
});
