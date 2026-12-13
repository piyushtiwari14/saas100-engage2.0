import { and, eq, sql } from 'drizzle-orm';
import {
  assertQuotaAvailable, broadcastRecipients, broadcasts, contacts, db, recordUsageEvent, whatsappTemplates, workspaces,
} from '@engage/db';
import { enqueueBroadcast, notifyQuotaWarning, sendWhatsAppTemplate } from '@engage/channels';

export function renderTemplateVariables(template: string, vars: Record<string, string>): string {
  return template.replace(/\{\{\s*(\d+)\s*\}\}/g, (_, n) => vars[n] ?? '');
}

/** {{1}}=name, {{2}}=email, {{3}}=phone unless the contact has numeric customFields overriding them. */
export function recipientVariables(c: { name: string | null; email: string | null; phone: string | null; customFields: Record<string, unknown> }) {
  const v: Record<string, string> = { '1': c.name ?? '', '2': c.email ?? '', '3': c.phone ?? '' };
  for (const [k, val] of Object.entries(c.customFields)) if (/^\d+$/.test(k)) v[k] = String(val);
  return v;
}

const META_THROTTLE_MS = 13; // ~80 msgs/sec Cloud API ceiling

export async function processBroadcastBatch(broadcastId: string, batchSize = 50): Promise<{ sent: number; failed: number }> {
  const [b] = await db.select().from(broadcasts).where(eq(broadcasts.id, broadcastId));
  if (!b || b.status === 'completed' || b.status === 'cancelled') return { sent: 0, failed: 0 };
  const [tpl] = await db.select().from(whatsappTemplates).where(and(eq(whatsappTemplates.id, b.templateId), eq(whatsappTemplates.workspaceId, b.workspaceId)));
  const [ws] = await db.select({ orgId: workspaces.organizationId }).from(workspaces).where(eq(workspaces.id, b.workspaceId));
  if (!tpl || !ws) throw new Error('Broadcast template/workspace missing');

  await db.update(broadcasts).set({ status: 'sending' }).where(eq(broadcasts.id, broadcastId));
  const batch = await db
    .select({ r: broadcastRecipients, c: contacts })
    .from(broadcastRecipients)
    .innerJoin(contacts, eq(contacts.id, broadcastRecipients.contactId))
    .where(and(eq(broadcastRecipients.broadcastId, broadcastId), eq(broadcastRecipients.workspaceId, b.workspaceId), eq(broadcastRecipients.status, 'queued')))
    .limit(batchSize);

  const paramCount = Math.max(0, ...[...tpl.body.matchAll(/\{\{\s*(\d+)\s*\}\}/g)].map((m) => Number(m[1])));
  let sent = 0, failed = 0;

  for (const { r, c } of batch) {
    const q = await assertQuotaAvailable(ws.orgId, 'whatsapp_messages', 1);
    if (!q.allowed) {
      await db.update(broadcasts).set({ status: 'paused_quota' }).where(eq(broadcasts.id, broadcastId));
      return { sent, failed }; // recipients stay queued; resume after upgrade
    }
    try {
      if (!c.phone) throw new Error('Contact has no phone');
      const vars = recipientVariables(c);
      await sendWhatsAppTemplate(b.workspaceId, c.phone, { name: tpl.name, language: tpl.language, params: Array.from({ length: paramCount }, (_, i) => vars[String(i + 1)] ?? '') });
      await db.update(broadcastRecipients).set({ status: 'sent', sentAt: new Date() }).where(eq(broadcastRecipients.id, r.id));
      await recordUsageEvent({ orgId: ws.orgId, workspaceId: b.workspaceId, resource: 'whatsapp_messages', quantity: 1, fundingSource: 'platform' });
      sent++;
    } catch (e) {
      await db.update(broadcastRecipients).set({ status: 'failed', error: String((e as Error).message).slice(0, 500) }).where(eq(broadcastRecipients.id, r.id));
      failed++;
    }
    await new Promise((res) => setTimeout(res, META_THROTTLE_MS));
  }

  if (sent) await notifyQuotaWarning(ws.orgId, b.workspaceId, 'whatsapp_messages');
  const [left] = await db
    .select({ n: sql<number>`count(*)::int` })
    .from(broadcastRecipients)
    .where(and(eq(broadcastRecipients.broadcastId, broadcastId), eq(broadcastRecipients.status, 'queued')));
  if ((left?.n ?? 0) > 0) await enqueueBroadcast({ workspaceId: b.workspaceId, broadcastId }, 1000);
  else await db.update(broadcasts).set({ status: 'completed' }).where(eq(broadcasts.id, broadcastId));
  return { sent, failed };
}
