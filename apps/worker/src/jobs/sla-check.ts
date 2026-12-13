import { and, inArray, isNotNull, lt, notExists, eq } from 'drizzle-orm';
import { conversations, db, messages } from '@engage/db';
import { getRedis, publishWorkspaceEvent } from '@engage/channels';

/** Flags open conversations past slaDueAt with no outbound reply. Redis NX key makes each breach fire once. */
export async function scanSlaBreaches(now = new Date()): Promise<number> {
  const overdue = await db
    .select({ id: conversations.id, workspaceId: conversations.workspaceId, slaDueAt: conversations.slaDueAt })
    .from(conversations)
    .where(
      and(
        inArray(conversations.status, ['open', 'pending']),
        isNotNull(conversations.slaDueAt),
        lt(conversations.slaDueAt, now),
        notExists(
          db.select({ x: messages.id }).from(messages).where(and(eq(messages.conversationId, conversations.id), eq(messages.direction, 'outbound'))),
        ),
      ),
    )
    .limit(500);

  let fired = 0;
  for (const c of overdue) {
    const first = await getRedis().set(`sla:breach:${c.id}`, '1', 'EX', 7 * 86400, 'NX');
    if (!first) continue;
    await publishWorkspaceEvent(c.workspaceId, { type: 'sla.breached', payload: { conversationId: c.id, dueAt: c.slaDueAt } });
    fired++;
  }
  return fired;
}
