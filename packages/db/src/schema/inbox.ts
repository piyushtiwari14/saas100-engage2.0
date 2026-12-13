import { sql } from 'drizzle-orm';
import { boolean, index, uniqueIndex, integer, jsonb, pgEnum, pgTable, smallint, text, timestamp, uuid } from 'drizzle-orm/pg-core';
import { pk, createdAt, updatedAt } from './_shared';
import { workspaces, users } from './tenancy';
import { contacts } from './crm';

const ws = () => uuid('workspace_id').notNull().references(() => workspaces.id, { onDelete: 'cascade' });

export const channelEnum = pgEnum('channel', ['email', 'livechat', 'whatsapp', 'gmb_review']);
export const conversationStatus = pgEnum('conversation_status', ['open', 'pending', 'resolved', 'closed']);
export const senderType = pgEnum('sender_type', ['contact', 'agent', 'ai', 'system']);
export const direction = pgEnum('direction', ['inbound', 'outbound']);

export const slaPolicies = pgTable('sla_policies', {
  id: pk(),
  workspaceId: ws(),
  name: text('name').notNull(),
  firstResponseMinutes: integer('first_response_minutes').notNull(),
  resolutionMinutes: integer('resolution_minutes').notNull(),
});

export const conversations = pgTable(
  'conversations',
  {
    id: pk(),
    workspaceId: ws(),
    contactId: uuid('contact_id').notNull().references(() => contacts.id, { onDelete: 'cascade' }),
    channel: channelEnum('channel').notNull(),
    status: conversationStatus('status').notNull().default('open'),
    assigneeId: uuid('assignee_id').references(() => users.id, { onDelete: 'set null' }),
    slaPolicyId: uuid('sla_policy_id').references(() => slaPolicies.id, { onDelete: 'set null' }),
    slaDueAt: timestamp('sla_due_at', { withTimezone: true }),
    subject: text('subject'),
    lastMessageAt: timestamp('last_message_at', { withTimezone: true }),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [
    index('conversations_ws_status_idx').on(t.workspaceId, t.status, t.lastMessageAt),
    index('conversations_contact_idx').on(t.contactId),
  ],
);

export const messages = pgTable(
  'messages',
  {
    id: pk(),
    workspaceId: ws(),
    conversationId: uuid('conversation_id').notNull().references(() => conversations.id, { onDelete: 'cascade' }),
    direction: direction('direction').notNull(),
    senderType: senderType('sender_type').notNull(),
    senderId: uuid('sender_id'),
    body: text('body').notNull().default(''),
    mediaAssetIds: jsonb('media_asset_ids').$type<string[]>().notNull().default([]),
    externalId: text('external_id'),
    createdAt: createdAt(),
  },
  (t) => [
    index('messages_conv_idx').on(t.conversationId, t.createdAt),
    // Provider redelivery / concurrent webhooks cannot insert the same provider message twice.
    uniqueIndex('messages_ws_external_uq').on(t.workspaceId, t.externalId).where(sql`${t.externalId} is not null`),
  ],
);

export const macros = pgTable('macros', {
  id: pk(),
  workspaceId: ws(),
  name: text('name').notNull(),
  body: text('body').notNull(),
  createdAt: createdAt(),
});

export const csatRatings = pgTable('csat_ratings', {
  id: pk(),
  workspaceId: ws(),
  conversationId: uuid('conversation_id').notNull().references(() => conversations.id, { onDelete: 'cascade' }),
  score: smallint('score').notNull(),
  comment: text('comment'),
  createdAt: createdAt(),
});

export const helpCollections = pgTable('help_collections', {
  id: pk(),
  workspaceId: ws(),
  title: text('title').notNull(),
  slug: text('slug').notNull(),
});

export const helpArticles = pgTable('help_articles', {
  id: pk(),
  workspaceId: ws(),
  collectionId: uuid('collection_id').references(() => helpCollections.id, { onDelete: 'set null' }),
  title: text('title').notNull(),
  slug: text('slug').notNull(),
  body: text('body').notNull(),
  published: boolean('published').notNull().default(false),
  createdAt: createdAt(),
  updatedAt: updatedAt(),
});

export const whatsappTemplates = pgTable('whatsapp_templates', {
  id: pk(),
  workspaceId: ws(),
  name: text('name').notNull(),
  language: text('language').notNull().default('en'),
  body: text('body').notNull(),
  metaStatus: text('meta_status').notNull().default('pending'),
});

export const broadcasts = pgTable('broadcasts', {
  id: pk(),
  workspaceId: ws(),
  templateId: uuid('template_id').notNull().references(() => whatsappTemplates.id),
  status: text('status').notNull().default('draft'),
  scheduledAt: timestamp('scheduled_at', { withTimezone: true }),
  createdAt: createdAt(),
});

export const broadcastRecipients = pgTable(
  'broadcast_recipients',
  {
    id: pk(),
    workspaceId: ws(),
    broadcastId: uuid('broadcast_id').notNull().references(() => broadcasts.id, { onDelete: 'cascade' }),
    contactId: uuid('contact_id').notNull().references(() => contacts.id, { onDelete: 'cascade' }),
    status: text('status').notNull().default('queued'),
    error: text('error'),
    sentAt: timestamp('sent_at', { withTimezone: true }),
  },
  (t) => [index('broadcast_recipients_idx').on(t.broadcastId, t.status)],
);
