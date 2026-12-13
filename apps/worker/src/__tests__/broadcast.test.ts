import { describe, it, expect } from 'vitest';
import { overageDelta } from '../jobs/stripe-usage-sync';
import { renderTemplateVariables, recipientVariables } from '../jobs/broadcast';

describe('broadcast template rendering', () => {
  it('substitutes numbered placeholders with recipient variables', () => {
    expect(renderTemplateVariables('Hi {{1}}, your order {{2}} is ready.', { '1': 'Alex', '2': '#42' })).toBe('Hi Alex, your order #42 is ready.');
  });
  it('blanks missing variables', () => {
    expect(renderTemplateVariables('Hi {{1}} {{9}}', { '1': 'A' })).toBe('Hi A ');
  });
  it('builds variables from contact with numeric custom-field overrides', () => {
    expect(recipientVariables({ name: 'Al', email: null, phone: '+1', customFields: { '2': 'VIP', note: 'x' } })).toEqual({ '1': 'Al', '2': 'VIP', '3': '+1' });
  });
});

describe('stripe overage delta', () => {
  it('reports only the unreported overage', () => {
    expect(overageDelta(900, 1000, 0)).toBe(0);
    expect(overageDelta(1250, 1000, 0)).toBe(250);
    expect(overageDelta(1300, 1000, 250)).toBe(50);
    expect(overageDelta(1300, 1000, 300)).toBe(0);
    expect(overageDelta(2_097_152 + 5, 0, 0, 1_048_576)).toBe(3);
  });
});
