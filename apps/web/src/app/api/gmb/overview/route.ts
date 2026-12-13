import { desc, eq } from 'drizzle-orm';
import { db, gmbApprovalRules, gmbLocations, gmbReviewComments, gmbPosts, gmbRankSnapshots, gmbReviews } from '@engage/db';
import { workspaceContext } from '@/lib/auth/session';
import { handle, json } from '@/lib/http';

export const GET = handle(async () => {
  const { workspaceId } = await workspaceContext('read');
  const w = <T extends { workspaceId: any }>(t: T) => eq(t.workspaceId, workspaceId);
  const [locations, reviews, posts, ranks, rules, comments] = await Promise.all([
    db.select().from(gmbLocations).where(w(gmbLocations)),
    db.select().from(gmbReviews).where(w(gmbReviews)).orderBy(desc(gmbReviews.createdAt)).limit(50),
    db.select().from(gmbPosts).where(w(gmbPosts)).orderBy(desc(gmbPosts.createdAt)).limit(50),
    db.select().from(gmbRankSnapshots).where(w(gmbRankSnapshots)).orderBy(desc(gmbRankSnapshots.capturedAt)).limit(200),
    db.select().from(gmbApprovalRules).where(w(gmbApprovalRules)),
    db.select().from(gmbReviewComments).where(w(gmbReviewComments)).orderBy(desc(gmbReviewComments.createdAt)).limit(300),
  ]);
  return json({ locations, reviews, posts, ranks, rules, comments, googleConnected: !!process.env.GOOGLE_CLIENT_ID });
});
