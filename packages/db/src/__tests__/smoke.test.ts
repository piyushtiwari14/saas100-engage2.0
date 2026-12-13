import { describe, it, expect } from 'vitest';

describe('monorepo smoke', () => {
  it('runs vitest in workspace', () => {
    expect(1 + 1).toBe(2);
  });
});
