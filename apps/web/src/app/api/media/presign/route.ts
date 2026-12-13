import { assertQuotaAvailable, recordUsageEvent } from '@engage/db';
import { createPresignedUpload, notifyQuotaWarning } from '@engage/channels';
import { workspaceContext } from '@/lib/auth/session';
import { body, handle, HttpError, json } from '@/lib/http';

const MAX_BYTES = 25 * 1024 * 1024;

export const POST = handle(async (req: Request) => {
  const { orgId, workspaceId } = await workspaceContext('write_inbox', 'ws_agent');
  const { filename, contentType, sizeBytes } = await body<{ filename?: string; contentType?: string; sizeBytes?: number }>(req);
  if (!filename || !contentType || !Number.isInteger(sizeBytes) || sizeBytes! <= 0) throw new HttpError(400, 'filename, contentType, sizeBytes required');
  if (sizeBytes! > MAX_BYTES) throw new HttpError(413, 'File too large (25MB max)');
  const q = await assertQuotaAvailable(orgId, 'storage_bytes', sizeBytes!);
  if (!q.allowed) throw new HttpError(402, 'Storage quota reached');
  const res = await createPresignedUpload({ workspaceId, filename, contentType, sizeBytes: sizeBytes! });
  await recordUsageEvent({ orgId, workspaceId, resource: 'storage_bytes', quantity: sizeBytes!, fundingSource: 'platform' });
  await notifyQuotaWarning(orgId, workspaceId, 'storage_bytes');
  return json({ ...res, warning: q.warningThresholdReached || undefined });
});
