import { pgEnum, pgTable, text, uuid, unique, index } from 'drizzle-orm/pg-core';
import { pk, createdAt, updatedAt } from './_shared';

export const orgRole = pgEnum('org_role', ['org_owner', 'org_admin', 'org_member']);
export const wsRole = pgEnum('ws_role', ['ws_admin', 'ws_agent', 'ws_viewer']);

export const users = pgTable('users', {
  id: pk(),
  email: text('email').notNull().unique(),
  name: text('name'),
  passwordHash: text('password_hash'),
  createdAt: createdAt(),
});

export const organizations = pgTable('organizations', {
  id: pk(),
  name: text('name').notNull(),
  createdAt: createdAt(),
  updatedAt: updatedAt(),
});

export const workspaces = pgTable(
  'workspaces',
  {
    id: pk(),
    organizationId: uuid('organization_id').notNull().references(() => organizations.id, { onDelete: 'cascade' }),
    name: text('name').notNull(),
    slug: text('slug').notNull().unique(),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [index('workspaces_org_idx').on(t.organizationId)],
);

export const organizationMembers = pgTable(
  'organization_members',
  {
    id: pk(),
    organizationId: uuid('organization_id').notNull().references(() => organizations.id, { onDelete: 'cascade' }),
    userId: uuid('user_id').notNull().references(() => users.id, { onDelete: 'cascade' }),
    role: orgRole('role').notNull().default('org_member'),
    createdAt: createdAt(),
  },
  (t) => [unique().on(t.organizationId, t.userId)],
);

export const workspaceMembers = pgTable(
  'workspace_members',
  {
    id: pk(),
    workspaceId: uuid('workspace_id').notNull().references(() => workspaces.id, { onDelete: 'cascade' }),
    userId: uuid('user_id').notNull().references(() => users.id, { onDelete: 'cascade' }),
    role: wsRole('role').notNull().default('ws_agent'),
    createdAt: createdAt(),
  },
  (t) => [unique().on(t.workspaceId, t.userId)],
);
