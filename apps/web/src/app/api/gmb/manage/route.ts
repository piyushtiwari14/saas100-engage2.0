import { and, eq } from 'drizzle-orm';
import { db, gmbApprovalRules, gmbLocations, gmbPosts } from '@engage/db';
import { workspaceContext } from '@/lib/auth/session';
import { body, handle, HttpError, json } from '@/lib/http';

/** POST {kind: 'location' | 'post' | 'rule', ...}. Locations and rules need ws_admin; posts need ws_agent. */
export const POST = handle(async (req: Request) => {
  const b = await body<any>(req);
  if (b.kind === 'post') {
    const { workspaceId } = await workspaceContext('write_inbox', 'ws_agent');
    if (!b.locationId || !b.body?.trim()) throw new HttpError(400, 'locationId and body required');
    const [loc] = await db.select({ id: gmbLocations.id }).from(gmbLocations).where(and(eq(gmbLocations.id, b.locationId), eq(gmbLocations.workspaceId, workspaceId)));
    if (!loc) throw new HttpError(404, 'Location not found');
    const at = b.scheduledAt ? new Date(b.scheduledAt) : new Date();
    const [p] = await db.insert(gmbPosts).values({ workspaceId, locationId: loc.id, body: b.body, status: 'scheduled', scheduledAt: at }).returning();
    return json({ post: p }, 201);
  }
  const { workspaceId } = await workspaceContext('manage_workspace', 'ws_admin');
  if (b.kind === 'location') {
    if (!b.name || !b.resourceName) throw new HttpError(400, 'name and resourceName required');
    const [l] = await db.insert(gmbLocations).values({
      workspaceId, name: b.name, googleLocationId: String(b.resourceName).split('/').pop()!, resourceName: b.resourceName,
      placeId: b.placeId ?? null, lat: b.lat ?? null, lng: b.lng ?? null, trackedKeywords: Array.isArray(b.trackedKeywords) ? b.trackedKeywords : [],
    }).onConflictDoNothing().returning();
    return json({ location: l ?? null }, 201);
  }
  if (b.kind === 'rule') {
    if (!['review_reply', 'post'].includes(b.actionType)) throw new HttpError(400, 'actionType review_reply|post');
    const [r] = await db.insert(gmbApprovalRules).values({ workspaceId, kind: b.actionType, maxAutoRating: b.maxStarRating ?? null, requireApproval: b.requireApproval !== false }).returning();
    return json({ rule: r }, 201);
  }
  throw new HttpError(400, 'unknown kind');
});
