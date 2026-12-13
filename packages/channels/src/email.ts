import { getWorkspaceSecretPlaintext } from '@engage/db';

export interface InboundEmail { id?: string; fromEmail: string; fromName?: string; subject?: string; body: string }

function parseAddress(raw: string): { email: string; name?: string } {
  const m = /^\s*"?([^"<]*?)"?\s*<([^>]+)>\s*$/.exec(raw);
  return m ? { email: m[2]!.trim(), name: m[1]?.trim() || undefined } : { email: raw.trim() };
}

/** Normalizes Resend / Postmark / Mailgun-style inbound payloads (adapter seam for future IMAP polling). */
export function parseInboundEmail(p: any): InboundEmail | null {
  const from = p?.From ?? p?.from ?? p?.sender;
  const body = p?.TextBody ?? p?.text ?? p?.['body-plain'] ?? p?.StrippedTextReply ?? '';
  if (!from) return null;
  const addr = parseAddress(typeof from === 'string' ? from : (from.email ?? ''));
  if (!addr.email) return null;
  return {
    id: p?.MessageID ?? p?.message_id ?? p?.['Message-Id'] ?? p?.id,
    fromEmail: addr.email,
    fromName: (typeof from === 'object' ? from.name : undefined) ?? addr.name ?? p?.FromName,
    subject: p?.Subject ?? p?.subject,
    body: String(body),
  };
}

export async function sendEmail(workspaceId: string, to: string, subject: string, body: string): Promise<{ providerMessageId: string }> {
  const [key, from] = await Promise.all([
    getWorkspaceSecretPlaintext(workspaceId, 'resend', 'api_key'),
    getWorkspaceSecretPlaintext(workspaceId, 'resend', 'from_address'),
  ]);
  if (!key || !from) throw new Error('Email credentials not configured for workspace');
  const res = await fetch('https://api.resend.com/emails', {
    method: 'POST',
    headers: { Authorization: `Bearer ${key}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({ from, to, subject, text: body }),
  });
  if (!res.ok) throw new Error(`Email send failed: ${res.status} ${await res.text()}`);
  return { providerMessageId: ((await res.json()) as { id?: string }).id ?? '' };
}
