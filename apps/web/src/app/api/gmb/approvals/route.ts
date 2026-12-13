import { and, desc, eq } from 'drizzle-orm';
import { db, gmbApprovalRequests, gmbLocations, gmbPosts, gmbReviews } from '@engage/db';
import { workspaceContext } from '@/lib/auth/session';
import { body, handle, HttpError, json } from '@/lib/http';

export const GET = handle(async () => {
  const { workspaceId } = await workspaceContext('read');
  const approvals = await db
    .select()
    .from(gmbApprovalRequests)
    .where(eq(gmbApprovalRequests.workspaceId, workspaceId))
    .orderBy(desc(gmbApprovalRequests.createdAt))
    .limit(50);

  const locations = await db.select().from(gmbLocations).where(eq(gmbLocations.workspaceId, workspaceId));
  const reviews = await db
    .select()
    .from(gmbReviews)
    .where(eq(gmbReviews.workspaceId, workspaceId))
    .orderBy(desc(gmbReviews.createdAt))
    .limit(50);

  return json({ approvals, locations, reviews });
});

export const POST = handle(async (req: Request) => {
  const { workspaceId, userId } = await workspaceContext('approve_gmb');
  const { id, decision, comment } = await body<{
    id?: string;
    decision?: 'approved' | 'rejected';
    comment?: string;
  }>(req);

  if (!id || (decision !== 'approved' && decision !== 'rejected')) {
    throw new HttpError(400, 'id and decision (approved|rejected) required');
  }

  const [reqRow] = await db
    .select()
    .from(gmbApprovalRequests)
    .where(and(eq(gmbApprovalRequests.id, id), eq(gmbApprovalRequests.workspaceId, workspaceId)));
  if (!reqRow) throw new HttpError(404, 'Approval request not found');

  await db.transaction(async (tx) => {
    await tx
      .update(gmbApprovalRequests)
      .set({ status: decision, decidedBy: userId, comment: comment ?? null })
      .where(and(eq(gmbApprovalRequests.id, id), eq(gmbApprovalRequests.workspaceId, workspaceId)));

    if (reqRow.reviewId) {
      await tx
        .update(gmbReviews)
        .set({ replyStatus: decision === 'approved' ? 'published' : 'draft' })
        .where(and(eq(gmbReviews.id, reqRow.reviewId), eq(gmbReviews.workspaceId, workspaceId)));
    }
    if (reqRow.postId) {
      await tx
        .update(gmbPosts)
        .set({ status: decision === 'approved' ? 'published' : 'rejected' })
        .where(and(eq(gmbPosts.id, reqRow.postId), eq(gmbPosts.workspaceId, workspaceId)));
    }
  });

  return json({ ok: true, id, status: decision });
});
