import { getQuotaState, type QuotaResource } from '@engage/db';
import { getRedis } from './redis';
import { publishWorkspaceEvent } from './realtime';

export const WARNING_THRESHOLDS = [80, 95] as const;

/** Highest threshold crossed by used/limit, or null. Pure. */
export function crossedThreshold(used: number, limit: number): number | null {
  if (limit <= 0) return null;
  const pct = (used / limit) * 100;
  return [...WARNING_THRESHOLDS].reverse().find((t) => pct >= t) ?? null;
}

/** Emits `quota.warning` once per org/resource/month/threshold. Never throws (best effort). */
export async function notifyQuotaWarning(orgId: string, workspaceId: string, resource: QuotaResource): Promise<void> {
  try {
    const st = await getQuotaState(orgId, resource);
    const t = crossedThreshold(st.used, st.limit);
    if (!t) return;
    const month = new Date().toISOString().slice(0, 7);
    const first = await getRedis().set(`quota:warn:${orgId}:${resource}:${month}:${t}`, '1', 'EX', 35 * 86400, 'NX');
    if (first) await publishWorkspaceEvent(workspaceId, { type: 'quota.warning', payload: { resource, threshold: t, used: st.used, limit: st.limit } });
  } catch { /* warnings must never break the main flow */ }
}
