import { sql } from 'drizzle-orm';
import { db, type DbTx } from './client';

/** Run fn in a transaction with `app.workspace_id` set (for RLS policies; queries must still filter by workspaceId). */
export async function withWorkspaceScope<T>(workspaceId: string, fn: (tx: DbTx) => Promise<T>): Promise<T> {
  if (!workspaceId?.trim()) throw new Error('workspaceId is required');
  return db.transaction(async (tx) => {
    await tx.execute(sql`select set_config('app.workspace_id', ${workspaceId}, true)`);
    return fn(tx);
  });
}
