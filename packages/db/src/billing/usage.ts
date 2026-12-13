import { db, type DbTx } from '../client';
import { usageEvents } from '../schema';

export async function recordUsageEvent(
  input: {
    orgId: string;
    workspaceId: string;
    resource: string;
    quantity: number;
    fundingSource: 'platform' | 'byok';
  },
  tx?: DbTx,
): Promise<void> {
  await (tx ?? db).insert(usageEvents).values({
    organizationId: input.orgId,
    workspaceId: input.workspaceId,
    resource: input.resource,
    quantity: input.quantity,
    fundingSource: input.fundingSource,
  });
}
