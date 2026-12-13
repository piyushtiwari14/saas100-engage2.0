import { describe, it, expect } from 'vitest';
import { mapStripeStatusToSubscription } from '../route';

describe('Stripe subscription sync', () => {
  it('maps active, past_due, canceled, and unpaid statuses accurately', () => {
    expect(mapStripeStatusToSubscription('active')).toBe('active');
    expect(mapStripeStatusToSubscription('past_due')).toBe('past_due');
    expect(mapStripeStatusToSubscription('canceled')).toBe('canceled');
    expect(mapStripeStatusToSubscription('unpaid')).toBe('restricted');
  });
});
