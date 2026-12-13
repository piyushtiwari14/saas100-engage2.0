import { PGlite } from '@electric-sql/pglite';
import { vector } from '@electric-sql/pglite/vector';
import { drizzle } from 'drizzle-orm/pglite';
import { migrate } from 'drizzle-orm/pglite/migrator';
import { fileURLToPath } from 'node:url';
import * as schema from '../schema';

/** In-process Postgres + pgvector with the real migrations applied. For tests only; no Docker needed. */
export async function createTestDb() {
  const db = drizzle(new PGlite({ extensions: { vector } }), { schema });
  await migrate(db, { migrationsFolder: fileURLToPath(new URL('../../drizzle', import.meta.url)) });
  return db;
}

/** Seeds one org (+subscription row) and one workspace. */
export async function seedTenant(db: Awaited<ReturnType<typeof createTestDb>>, limits: Record<string, { limit: number; allowOverage: boolean }> = {}) {
  const [org] = await db.insert(schema.organizations).values({ name: 'Org' }).returning();
  await db.insert(schema.subscriptions).values({ organizationId: org!.id, limits });
  const [ws] = await db.insert(schema.workspaces).values({ organizationId: org!.id, name: 'W', slug: `w-${Math.random().toString(36).slice(2)}` }).returning();
  return { orgId: org!.id, workspaceId: ws!.id };
}
