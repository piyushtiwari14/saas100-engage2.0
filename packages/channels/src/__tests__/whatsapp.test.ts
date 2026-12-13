import { describe, it, expect } from 'vitest';
import { createHmac } from 'node:crypto';
import { verifyMetaSignature, parseInboundWhatsApp } from '../whatsapp';
import { parseInboundEmail } from '../email';

describe('WhatsApp Cloud API signature', () => {
  it('validates X-Hub-Signature-256 header', () => {
    const body = '{"entry":[]}';
    const secret = 'test-secret';
    const sig = 'sha256=' + createHmac('sha256', secret).update(body).digest('hex');
    expect(verifyMetaSignature(body, sig, secret)).toBe(true);
    expect(verifyMetaSignature(body, 'sha256=bad', secret)).toBe(false);
    expect(verifyMetaSignature(body, '', secret)).toBe(false);
  });
  it('parses inbound text messages', () => {
    const payload = { entry: [{ changes: [{ value: {
      contacts: [{ wa_id: '15551234567', profile: { name: 'Alex' } }],
      messages: [{ id: 'wamid.1', from: '15551234567', type: 'text', text: { body: 'hi' } }],
    } }] }] };
    expect(parseInboundWhatsApp(payload)).toEqual([{ id: 'wamid.1', from: '15551234567', name: 'Alex', body: 'hi' }]);
    expect(parseInboundWhatsApp({})).toEqual([]);
  });
});

describe('inbound email parsing', () => {
  it('handles "Name <addr>" and Postmark fields', () => {
    expect(parseInboundEmail({ From: 'Sam Lee <Sam@x.com>', Subject: 'Help', TextBody: 'hello', MessageID: 'm1' })).toEqual({
      id: 'm1', fromEmail: 'Sam@x.com', fromName: 'Sam Lee', subject: 'Help', body: 'hello',
    });
    expect(parseInboundEmail({})).toBeNull();
  });
});
