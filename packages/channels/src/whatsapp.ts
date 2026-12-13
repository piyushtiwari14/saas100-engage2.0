import { createHmac, timingSafeEqual } from 'node:crypto';
import { getWorkspaceSecretPlaintext } from '@engage/db';

export function verifyMetaSignature(rawBody: string, signatureHeader: string, appSecret: string): boolean {
  const expected = 'sha256=' + createHmac('sha256', appSecret).update(rawBody).digest('hex');
  const a = Buffer.from(expected);
  const b = Buffer.from(signatureHeader ?? '');
  return a.length === b.length && timingSafeEqual(a, b);
}

export interface InboundWhatsApp { id: string; from: string; name?: string; body: string }

/** Extracts text messages from a Meta Cloud API webhook payload. Non-text messages get a placeholder body. */
export function parseInboundWhatsApp(payload: any): InboundWhatsApp[] {
  const out: InboundWhatsApp[] = [];
  for (const entry of payload?.entry ?? []) {
    for (const change of entry?.changes ?? []) {
      const names = new Map<string, string>(
        (change?.value?.contacts ?? []).map((c: any) => [c.wa_id, c.profile?.name]),
      );
      for (const m of change?.value?.messages ?? []) {
        out.push({
          id: m.id,
          from: m.from,
          name: names.get(m.from),
          body: m.type === 'text' ? (m.text?.body ?? '') : `[${m.type ?? 'unsupported'} message]`,
        });
      }
    }
  }
  return out;
}

export async function sendWhatsAppMessage(workspaceId: string, toPhone: string, body: string): Promise<{ providerMessageId: string }> {
  const [token, phoneId] = await Promise.all([
    getWorkspaceSecretPlaintext(workspaceId, 'meta_whatsapp', 'access_token'),
    getWorkspaceSecretPlaintext(workspaceId, 'meta_whatsapp', 'phone_number_id'),
  ]);
  if (!token || !phoneId) throw new Error('WhatsApp credentials not configured for workspace');
  const res = await fetch(`https://graph.facebook.com/v21.0/${phoneId}/messages`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({ messaging_product: 'whatsapp', to: toPhone.replace(/^\+/, ''), type: 'text', text: { body } }),
  });
  if (!res.ok) throw new Error(`WhatsApp send failed: ${res.status} ${await res.text()}`);
  const json = (await res.json()) as { messages?: Array<{ id: string }> };
  return { providerMessageId: json.messages?.[0]?.id ?? '' };
}

/** Approved-template send (used by broadcasts). */
export async function sendWhatsAppTemplate(
  workspaceId: string,
  toPhone: string,
  template: { name: string; language: string; params: string[] },
): Promise<{ providerMessageId: string }> {
  const [token, phoneId] = await Promise.all([
    getWorkspaceSecretPlaintext(workspaceId, 'meta_whatsapp', 'access_token'),
    getWorkspaceSecretPlaintext(workspaceId, 'meta_whatsapp', 'phone_number_id'),
  ]);
  if (!token || !phoneId) throw new Error('WhatsApp credentials not configured for workspace');
  const res = await fetch(`https://graph.facebook.com/v21.0/${phoneId}/messages`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({
      messaging_product: 'whatsapp',
      to: toPhone.replace(/^\+/, ''),
      type: 'template',
      template: {
        name: template.name,
        language: { code: template.language },
        components: [{ type: 'body', parameters: template.params.map((text) => ({ type: 'text', text })) }],
      },
    }),
  });
  if (!res.ok) throw new Error(`WhatsApp template send failed: ${res.status} ${await res.text()}`);
  const json = (await res.json()) as { messages?: Array<{ id: string }> };
  return { providerMessageId: json.messages?.[0]?.id ?? '' };
}
