import { and, desc, eq } from 'drizzle-orm';
import { contacts, conversations, db } from '@engage/db';
import { workspaceContext } from '@/lib/auth/session';
import { handle, json } from '@/lib/http';

export const GET = handle(async (req: Request) => {
  const { workspaceId } = await workspaceContext('read');
  const u = new URL(req.url);
  const status = u.searchParams.get('status');
  const channel = u.searchParams.get('channel');
  const rows = await db
    .select({ c: conversations, contactName: contacts.name, contactEmail: contacts.email, contactPhone: contacts.phone })
    .from(conversations)
    .innerJoin(contacts, eq(contacts.id, conversations.contactId))
    .where(and(
      eq(conversations.workspaceId, workspaceId),
      status ? eq(conversations.status, status as any) : undefined,
      channel ? eq(conversations.channel, channel as any) : undefined,
    ))
    .orderBy(desc(conversations.lastMessageAt)).limit(100);
  return json({ conversations: rows.map((r) => ({ ...r.c, contactName: r.contactName ?? r.contactEmail ?? r.contactPhone ?? 'Unknown' })) });
});
