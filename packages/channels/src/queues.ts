import { Queue } from 'bullmq';

export const QUEUES = { broadcast: 'broadcast', sla: 'sla', gmb: 'gmb-sync', workflow: 'workflow', billing: 'billing' } as const;
export type QueueName = (typeof QUEUES)[keyof typeof QUEUES];

/** BullMQ needs maxRetriesPerRequest: null, so pass connection options rather than the shared client. */
export function redisConnection() {
  const u = new URL(process.env.REDIS_URL ?? 'redis://localhost:6380');
  return { host: u.hostname, port: Number(u.port || 6379), password: u.password || undefined, username: u.username || undefined, maxRetriesPerRequest: null as null };
}

const cache = new Map<string, Queue>();
export function getQueue(name: QueueName): Queue {
  let q = cache.get(name);
  if (!q) cache.set(name, (q = new Queue(name, { connection: redisConnection() })));
  return q;
}

// Every payload carries workspaceId; jobIds are deterministic so duplicate triggers collapse.
export interface BroadcastJob { workspaceId: string; broadcastId: string }
export interface WorkflowJob { workspaceId: string; runId: string; resumeToken?: string }
export interface GmbSyncJob { workspaceId: string }

export const enqueueBroadcast = (j: BroadcastJob, delay = 0) =>
  getQueue('broadcast').add('batch', j, { delay, removeOnComplete: 100, removeOnFail: 500 });

export const enqueueWorkflow = (j: WorkflowJob, delay = 0) =>
  getQueue('workflow').add('advance', j, {
    delay,
    jobId: j.resumeToken ? `wf-${j.runId}-${j.resumeToken}`.replace(/:/g, '_') : undefined,
    removeOnComplete: 100,
    removeOnFail: 500,
  });
