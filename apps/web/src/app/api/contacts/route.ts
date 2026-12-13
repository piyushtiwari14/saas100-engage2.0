import { and, desc, eq, ilike, or } from 'drizzle-orm';
import { contacts, db, resolveOrCreateContact } from '@engage/db';
import { workspaceContext } from '@/lib/auth/session';
import { body, handle, HttpError, json } from '@/lib/http';

export const GET = handle(async (req: Request) => {
  const { workspaceId } = await workspaceContext('read');
  const u = new URL(req.url);
  const q = u.searchParams.get('q')?.trim();
  const limit = Math.min(Number(u.searchParams.get('limit') ?? 50), 200);
  const rows = await db.select().from(contacts)
    .where(and(eq(contacts.workspaceId, workspaceId), q ? or(ilike(contacts.name, `%${q}%`), ilike(contacts.email, `%${q}%`), ilike(contacts.phone, `%${q}%`)) : undefined))
    .orderBy(desc(contacts.createdAt)).limit(limit).offset(Number(u.searchParams.get('offset') ?? 0));
  return json({ contacts: rows });
});

export const POST = handle(async (req: Request) => {
  const { workspaceId } = await workspaceContext('write_inbox', 'ws_agent');
  const { name, email, phone } = await body<{ name?: string; email?: string; phone?: string }>(req);
  const key = email?.trim() ? { channel: 'email' as const, externalId: email } : phone?.trim() ? { channel: 'whatsapp' as const, externalId: phone } : null;
  if (!key) throw new HttpError(400, 'email or phone required');
  const r = await resolveOrCreateContact(workspaceId, { ...key, name, email, phone });
  return json(r, r.created ? 201 : 200);
});
