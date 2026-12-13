import { describe, it, expect } from 'vitest';
import { evaluateApprovalRules } from '../gmb';
import { MockRankProvider } from '../rank-provider';

describe('GMB approval rules', () => {
  it('requires human approval for low-star reviews or posts when rule matches', () => {
    const rules = [{ actionType: 'review_reply', maxStarRating: 3, requireApproval: true }];
    expect(evaluateApprovalRules(rules, { actionType: 'review_reply', starRating: 2 })).toBe(true);
    expect(evaluateApprovalRules(rules, { actionType: 'review_reply', starRating: 5 })).toBe(false);
    expect(evaluateApprovalRules(rules, { actionType: 'post' })).toBe(false);
  });
  it('requires approval for posts when a post rule exists', () => {
    expect(evaluateApprovalRules([{ actionType: 'post', requireApproval: true }], { actionType: 'post' })).toBe(true);
  });
});

describe('MockRankProvider', () => {
  it('is deterministic', async () => {
    const p = new MockRankProvider();
    const i = { keyword: 'plumber', lat: 1, lng: 2, placeId: 'p1' };
    expect(await p.fetchLocalRank(i)).toEqual(await p.fetchLocalRank(i));
  });
});
