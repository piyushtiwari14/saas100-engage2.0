import { bigint, boolean, index, jsonb, pgEnum, pgTable, text, timestamp, unique, uuid } from 'drizzle-orm/pg-core';
import { pk, createdAt, updatedAt } from './_shared';
import { organizations, workspaces } from './tenancy';

export const fundingSource = pgEnum('funding_source', ['platform', 'byok']);

export const subscriptions = pgTable('subscriptions', {
  id: pk(),
  organizationId: uuid('organization_id').notNull().unique().references(() => organizations.id, { onDelete: 'cascade' }),
  stripeCustomerId: text('stripe_customer_id'),
  stripeSubscriptionId: text('stripe_subscription_id'),
  planTier: text('plan_tier').notNull().default('free'),
  status: text('status').notNull().default('active'),
  limits: jsonb('limits').$type<Record<string, { limit: number; allowOverage: boolean }>>().notNull().default({}),
  // Overage already reported to Stripe meters: { resource: { period: '2026-12', units: n } }
  reportedOverage: jsonb('reported_overage').$type<Record<string, { period: string; units: number }>>().notNull().default({}),
  currentPeriodEnd: timestamp('current_period_end', { withTimezone: true }),
  createdAt: createdAt(),
  updatedAt: updatedAt(),
});

export const usageEvents = pgTable(
  'usage_events',
  {
    id: pk(),
    organizationId: uuid('organization_id').notNull().references(() => organizations.id, { onDelete: 'cascade' }),
    workspaceId: uuid('workspace_id').notNull().references(() => workspaces.id, { onDelete: 'cascade' }),
    resource: text('resource').notNull(),
    quantity: bigint('quantity', { mode: 'number' }).notNull(),
    fundingSource: fundingSource('funding_source').notNull(),
    createdAt: createdAt(),
  },
  (t) => [index('usage_events_org_resource_idx').on(t.organizationId, t.resource, t.createdAt)],
);

export const workspaceSecrets = pgTable(
  'workspace_secrets',
  {
    id: pk(),
    workspaceId: uuid('workspace_id').notNull().references(() => workspaces.id, { onDelete: 'cascade' }),
    provider: text('provider').notNull(),
    keyName: text('key_name').notNull(),
    ciphertext: text('ciphertext').notNull(),
    hint: text('hint').notNull(),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [unique().on(t.workspaceId, t.provider, t.keyName)],
);

export const mediaAssets = pgTable('media_assets', {
  id: pk(),
  workspaceId: uuid('workspace_id').notNull().references(() => workspaces.id, { onDelete: 'cascade' }),
  s3Key: text('s3_key').notNull(),
  filename: text('filename').notNull(),
  mimeType: text('mime_type').notNull(),
  sizeBytes: bigint('size_bytes', { mode: 'number' }).notNull(),
  createdAt: createdAt(),
});
