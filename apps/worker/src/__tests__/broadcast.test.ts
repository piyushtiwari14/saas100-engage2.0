import { describe, it, expect } from 'vitest';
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
