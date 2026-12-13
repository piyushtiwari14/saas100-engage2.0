import { and, eq, sql } from 'drizzle-orm';
import { db } from '../client';
import { contactIdentities, contacts, contactTags, conversations, deals } from '../schema';

export type IdentityChannel = 'email' | 'whatsapp' | 'livechat' | 'gmb_review';

export function normalizeIdentityKey(channel: IdentityChannel, externalId: string): string {
  const v = externalId.trim();
  if (channel === 'email') return v.toLowerCase();
  if (channel === 'whatsapp') {
    const digits = v.replace(/\D/g, '');
    return digits ? `+${digits}` : '';
  }
  return v;
}

export interface ResolveInput {
  channel: IdentityChannel;
  externalId: string;
  name?: string;
  email?: string;
  phone?: string;
}

/**
 * Exact email/E.164 match auto-links within the workspace; otherwise creates a contact.
 * Concurrent webhooks are safe: identity insert uses ON CONFLICT DO NOTHING on the
 * (workspace, channel, external_id) unique key, and the loser deletes its orphan contact and re-selects.
 */
export async function resolveOrCreateContact(
  workspaceId: string,
  input: ResolveInput,
): Promise<{ contactId: string; created: boolean }> {
  const key = normalizeIdentityKey(input.channel, input.externalId);
  if (!key) throw new Error('externalId is required');
  const email = input.email ? normalizeIdentityKey('email', input.email) : input.channel === 'email' ? key : undefined;
  const phone = input.phone ? normalizeIdentityKey('whatsapp', input.phone) : input.channel === 'whatsapp' ? key : undefined;

  const existingIdentity = async (tx: Pick<typeof db, 'select'>) => {
    const [row] = await tx
      .select({ contactId: contactIdentities.contactId })
      .from(contactIdentities)
      .where(and(eq(contactIdentities.workspaceId, workspaceId), eq(contactIdentities.channel, input.channel), eq(contactIdentities.externalId, key)));
    return row?.contactId;
  };

  return db.transaction(async (tx) => {
    const found = await existingIdentity(tx);
    if (found) return { contactId: found, created: false };

    let contactId: string | undefined;
    if (email || phone) {
      const [m] = await tx
        .select({ id: contacts.id })
        .from(contacts)
        .where(
          and(
            eq(contacts.workspaceId, workspaceId),
            email && phone
              ? sql`(${contacts.email} = ${email} or ${contacts.phone} = ${phone})`
              : email
                ? eq(contacts.email, email)
                : eq(contacts.phone, phone!),
          ),
        )
        .limit(1);
      contactId = m?.id;
    }

    let created = false;
    if (!contactId) {
      const [c] = await tx
        .insert(contacts)
        .values({ workspaceId, name: input.name ?? null, email: email ?? null, phone: phone ?? null })
        .returning({ id: contacts.id });
      contactId = c!.id;
      created = true;
    }

    const inserted = await tx
      .insert(contactIdentities)
      .values({ workspaceId, contactId, channel: input.channel, externalId: key })
      .onConflictDoNothing()
      .returning({ id: contactIdentities.id });

    if (inserted.length === 0) {
      // Lost a race: another tx created this identity first.
      if (created) await tx.delete(contacts).where(eq(contacts.id, contactId));
      const winner = await existingIdentity(tx);
      if (!winner) throw new Error('identity resolution failed');
      return { contactId: winner, created: false };
    }
    return { contactId, created };
  });
}

/** Move all of source's data onto target (same workspace), then delete source. */
export async function mergeContacts(workspaceId: string, sourceContactId: string, targetContactId: string): Promise<void> {
  if (sourceContactId === targetContactId) throw new Error('Cannot merge a contact into itself');
  await db.transaction(async (tx) => {
    const rows = await tx
      .select()
      .from(contacts)
      .where(and(eq(contacts.workspaceId, workspaceId), sql`${contacts.id} in (${sourceContactId}, ${targetContactId})`))
      .for('update');
    const src = rows.find((r) => r.id === sourceContactId);
    const tgt = rows.find((r) => r.id === targetContactId);
    if (!src || !tgt) throw new Error('Contact not found in workspace');

    // Drop source identities/tags that would collide, then repoint the rest.
    await tx.execute(sql`delete from contact_identities s using contact_identities t
      where s.contact_id = ${sourceContactId} and t.contact_id = ${targetContactId}
      and s.workspace_id = t.workspace_id and s.channel = t.channel and s.external_id = t.external_id`);
    await tx.update(contactIdentities).set({ contactId: targetContactId }).where(eq(contactIdentities.contactId, sourceContactId));
    await tx.execute(sql`delete from contact_tags s using contact_tags t
      where s.contact_id = ${sourceContactId} and t.contact_id = ${targetContactId} and s.tag_id = t.tag_id`);
    await tx.update(contactTags).set({ contactId: targetContactId }).where(eq(contactTags.contactId, sourceContactId));
    await tx.update(conversations).set({ contactId: targetContactId }).where(eq(conversations.contactId, sourceContactId));
    await tx.update(deals).set({ contactId: targetContactId }).where(eq(deals.contactId, sourceContactId));

    await tx
      .update(contacts)
      .set({
        name: tgt.name ?? src.name,
        email: tgt.email ?? src.email,
        phone: tgt.phone ?? src.phone,
        customFields: { ...src.customFields, ...tgt.customFields },
      })
      .where(eq(contacts.id, targetContactId));
    await tx.delete(contacts).where(eq(contacts.id, sourceContactId));
  });
}
