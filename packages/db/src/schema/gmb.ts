import { boolean, doublePrecision, index, integer, jsonb, pgTable, smallint, text, timestamp, unique, uuid } from 'drizzle-orm/pg-core';
import { pk, createdAt } from './_shared';
import { workspaces, users } from './tenancy';
import { conversations } from './inbox';

const ws = () => uuid('workspace_id').notNull().references(() => workspaces.id, { onDelete: 'cascade' });

export const gmbLocations = pgTable(
  'gmb_locations',
  {
    id: pk(),
    workspaceId: ws(),
    googleLocationId: text('google_location_id').notNull(),
    name: text('name').notNull(),
    resourceName: text('resource_name'), // e.g. accounts/123/locations/456
    placeId: text('place_id'),
    lat: doublePrecision('lat'),
    lng: doublePrecision('lng'),
    trackedKeywords: jsonb('tracked_keywords').$type<string[]>().notNull().default([]),
    lastSyncedAt: timestamp('last_synced_at', { withTimezone: true }),
  },
  (t) => [unique().on(t.workspaceId, t.googleLocationId)],
);

export const gmbReviews = pgTable(
  'gmb_reviews',
  {
    id: pk(),
    workspaceId: ws(),
    locationId: uuid('location_id').notNull().references(() => gmbLocations.id, { onDelete: 'cascade' }),
    conversationId: uuid('conversation_id').references(() => conversations.id, { onDelete: 'set null' }),
    googleReviewId: text('google_review_id').notNull(),
    reviewerName: text('reviewer_name'),
    rating: smallint('rating').notNull(),
    comment: text('comment'),
    replyText: text('reply_text'),
    replyStatus: text('reply_status').notNull().default('none'), // none | draft | pending_approval | published
    createdAt: createdAt(),
  },
  (t) => [unique().on(t.workspaceId, t.googleReviewId)],
);

export const gmbPosts = pgTable('gmb_posts', {
  id: pk(),
  workspaceId: ws(),
  locationId: uuid('location_id').notNull().references(() => gmbLocations.id, { onDelete: 'cascade' }),
  body: text('body').notNull(),
  mediaAssetIds: jsonb('media_asset_ids').$type<string[]>().notNull().default([]),
  status: text('status').notNull().default('draft'),
  scheduledAt: timestamp('scheduled_at', { withTimezone: true }),
  createdAt: createdAt(),
});

export const gmbApprovalRules = pgTable('gmb_approval_rules', {
  id: pk(),
  workspaceId: ws(),
  kind: text('kind').notNull(), // 'review_reply' | 'post'
  maxAutoRating: smallint('max_auto_rating'),
  requireApproval: boolean('require_approval').notNull().default(true),
});

export const gmbApprovalRequests = pgTable(
  'gmb_approval_requests',
  {
    id: pk(),
    workspaceId: ws(),
    reviewId: uuid('review_id').references(() => gmbReviews.id, { onDelete: 'cascade' }),
    postId: uuid('post_id').references(() => gmbPosts.id, { onDelete: 'cascade' }),
    status: text('status').notNull().default('pending'),
    decidedBy: uuid('decided_by').references(() => users.id, { onDelete: 'set null' }),
    comment: text('comment'),
    createdAt: createdAt(),
  },
  (t) => [index('gmb_approval_ws_status_idx').on(t.workspaceId, t.status)],
);

export const gmbRankSnapshots = pgTable('gmb_rank_snapshots', {
  id: pk(),
  workspaceId: ws(),
  locationId: uuid('location_id').notNull().references(() => gmbLocations.id, { onDelete: 'cascade' }),
  keyword: text('keyword').notNull(),
  rank: integer('rank'),
  capturedAt: timestamp('captured_at', { withTimezone: true }).notNull().defaultNow(),
});

export const gmbReviewComments = pgTable(
  'gmb_review_comments',
  {
    id: pk(),
    workspaceId: ws(),
    reviewId: uuid('review_id').notNull().references(() => gmbReviews.id, { onDelete: 'cascade' }),
    userId: uuid('user_id').references(() => users.id, { onDelete: 'set null' }),
    body: text('body').notNull(),
    createdAt: createdAt(),
  },
  (t) => [index('gmb_review_comments_review_idx').on(t.reviewId)],
);
