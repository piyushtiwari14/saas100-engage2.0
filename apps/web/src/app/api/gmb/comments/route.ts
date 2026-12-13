import { and, asc, eq } from 'drizzle-orm';
import { db, gmbReviewComments, gmbReviews } from '@engage/db';
import { workspaceContext } from '@/lib/auth/session';
import { body, handle, HttpError, json } from '@/lib/http';

export const GET = handle(async (req: Request) => {
  const { workspaceId } = await workspaceContext('read');
  const reviewId = new URL(req.url).searchParams.get('reviewId');
  if (!reviewId) throw new HttpError(400, 'reviewId required');
  return json({ comments: await db.select().from(gmbReviewComments).where(and(eq(gmbReviewComments.workspaceId, workspaceId), eq(gmbReviewComments.reviewId, reviewId))).orderBy(asc(gmbReviewComments.createdAt)) });
});

/** Internal comment on a review. Viewers (clients) may comment: it is part of their approval role. */
export const POST = handle(async (req: Request) => {
  const { workspaceId, userId } = await workspaceContext('approve_gmb');
  const { reviewId, body: text } = await body<{ reviewId?: string; body?: string }>(req);
  if (!reviewId || !text?.trim()) throw new HttpError(400, 'reviewId and body required');
  const [r] = await db.select({ id: gmbReviews.id }).from(gmbReviews).where(and(eq(gmbReviews.id, reviewId), eq(gmbReviews.workspaceId, workspaceId)));
  if (!r) throw new HttpError(404, 'Review not found');
  const [c] = await db.insert(gmbReviewComments).values({ workspaceId, reviewId, userId, body: text.trim().slice(0, 2000) }).returning();
  return json({ comment: c }, 201);
});
