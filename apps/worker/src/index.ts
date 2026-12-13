import { Worker } from 'bullmq';
import { db, gmbLocations } from '@engage/db';
import { QUEUES, getQueue, redisConnection, type BroadcastJob, type GmbSyncJob, type WorkflowJob } from '@engage/channels';
import { processBroadcastBatch } from './jobs/broadcast';
import { syncWorkspaceGmb } from './jobs/gmb-sync';
import { scanSlaBreaches } from './jobs/sla-check';
import { syncStripeUsage } from './jobs/stripe-usage-sync';
import { runWorkflowJob } from './jobs/workflow-runner';

const connection = redisConnection();
const log = (...a: unknown[]) => console.log(new Date().toISOString(), ...a);

const workers = [
  new Worker<BroadcastJob>(QUEUES.broadcast, (j) => processBroadcastBatch(j.data.broadcastId), { connection, concurrency: 2 }),
  new Worker(QUEUES.sla, () => scanSlaBreaches(), { connection }),
  new Worker<GmbSyncJob | { tick: true }>(
    QUEUES.gmb,
    async (j) => {
      if ('tick' in j.data) {
        // Fan out one tenant-scoped job per workspace that has locations.
        const rows = await db.selectDistinct({ workspaceId: gmbLocations.workspaceId }).from(gmbLocations);
        for (const r of rows) await getQueue('gmb-sync').add('sync', { workspaceId: r.workspaceId }, { jobId: `gmb-${r.workspaceId}-${Math.floor(Date.now() / 600_000)}`, removeOnComplete: 50 });
        return rows.length;
      }
      return syncWorkspaceGmb(j.data.workspaceId);
    },
    { connection, concurrency: 2 },
  ),
  new Worker<WorkflowJob>(QUEUES.workflow, (j) => runWorkflowJob(j.data), { connection, concurrency: 5 }),
  new Worker(QUEUES.billing, () => syncStripeUsage(), { connection }),
];

await getQueue('billing').add('stripe-usage', {}, { repeat: { every: 60 * 60_000 }, removeOnComplete: 10 });
await getQueue('sla').add('scan', {}, { repeat: { every: 60_000 }, removeOnComplete: 10 });
await getQueue('gmb-sync').add('tick', { tick: true }, { repeat: { every: 15 * 60_000 }, removeOnComplete: 10 });

for (const w of workers) {
  w.on('failed', (job, err) => log(`[${w.name}] job ${job?.id} failed:`, err.message));
  w.on('completed', (job) => log(`[${w.name}] job ${job.id} done`));
}
log('worker started:', workers.map((w) => w.name).join(', '));

const shutdown = async () => {
  await Promise.all(workers.map((w) => w.close()));
  process.exit(0);
};
process.on('SIGTERM', shutdown);
process.on('SIGINT', shutdown);
