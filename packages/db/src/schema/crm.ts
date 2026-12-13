import { index, integer, jsonb, numeric, pgTable, text, timestamp, unique, uuid } from 'drizzle-orm/pg-core';
import { pk, createdAt, updatedAt } from './_shared';
import { workspaces } from './tenancy';

const ws = () => uuid('workspace_id').notNull().references(() => workspaces.id, { onDelete: 'cascade' });

export const contacts = pgTable(
  'contacts',
  {
    id: pk(),
    workspaceId: ws(),
    name: text('name'),
    email: text('email'),
    phone: text('phone'), // E.164
    customFields: jsonb('custom_fields').$type<Record<string, unknown>>().notNull().default({}),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [index('contacts_ws_email_idx').on(t.workspaceId, t.email), index('contacts_ws_phone_idx').on(t.workspaceId, t.phone)],
);

export const contactIdentities = pgTable(
  'contact_identities',
  {
    id: pk(),
    workspaceId: ws(),
    contactId: uuid('contact_id').notNull().references(() => contacts.id, { onDelete: 'cascade' }),
    channel: text('channel').notNull(),
    externalId: text('external_id').notNull(),
    createdAt: createdAt(),
  },
  (t) => [unique().on(t.workspaceId, t.channel, t.externalId)],
);

export const tags = pgTable(
  'tags',
  { id: pk(), workspaceId: ws(), name: text('name').notNull(), color: text('color') },
  (t) => [unique().on(t.workspaceId, t.name)],
);

export const contactTags = pgTable(
  'contact_tags',
  {
    id: pk(),
    workspaceId: ws(),
    contactId: uuid('contact_id').notNull().references(() => contacts.id, { onDelete: 'cascade' }),
    tagId: uuid('tag_id').notNull().references(() => tags.id, { onDelete: 'cascade' }),
  },
  (t) => [unique().on(t.contactId, t.tagId)],
);

export const pipelines = pgTable('pipelines', {
  id: pk(),
  workspaceId: ws(),
  name: text('name').notNull(),
  createdAt: createdAt(),
});

export const pipelineStages = pgTable('pipeline_stages', {
  id: pk(),
  workspaceId: ws(),
  pipelineId: uuid('pipeline_id').notNull().references(() => pipelines.id, { onDelete: 'cascade' }),
  name: text('name').notNull(),
  position: integer('position').notNull(),
});

export const deals = pgTable(
  'deals',
  {
    id: pk(),
    workspaceId: ws(),
    contactId: uuid('contact_id').notNull().references(() => contacts.id, { onDelete: 'cascade' }),
    pipelineId: uuid('pipeline_id').notNull().references(() => pipelines.id, { onDelete: 'cascade' }),
    stageId: uuid('stage_id').notNull().references(() => pipelineStages.id),
    conversationId: uuid('conversation_id'), // FK to conversations omitted to avoid circular import; app-enforced
    title: text('title').notNull(),
    value: numeric('value', { precision: 14, scale: 2 }),
    closedAt: timestamp('closed_at', { withTimezone: true }),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [index('deals_ws_stage_idx').on(t.workspaceId, t.stageId)],
);
