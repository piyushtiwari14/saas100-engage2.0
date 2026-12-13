import { and, eq, lte, inArray } from 'drizzle-orm';
import { complete } from '@engage/ai';
import {
  createLocalPost, createRankProvider, evaluateApprovalRules, fetchReviews, getGoogleAccessToken, ingestInboundMessage,
  publishWorkspaceEvent, replyToReview,
} from '@engage/channels';
import { db, gmbApprovalRequests, gmbApprovalRules, gmbLocations, gmbPosts, gmbRankSnapshots, gmbReviews } from '@engage/db';

async function rules(workspaceId: string) {
  const rows = await db.select().from(gmbApprovalRules).where(eq(gmbApprovalRules.workspaceId, workspaceId));
  return rows.map((r) => ({ actionType: r.kind, maxStarRating: r.maxAutoRating ?? undefined, requireApproval: r.requireApproval }));
}

export async function syncWorkspaceGmb(workspaceId: string): Promise<{ newReviews: number; postsPublished: number; ranks: number }> {
  const locations = await db.select().from(gmbLocations).where(eq(gmbLocations.workspaceId, workspaceId));
  if (!locations.length) return { newReviews: 0, postsPublished: 0, ranks: 0 };
  const token = await getGoogleAccessToken(workspaceId);
  const approvalRules = await rules(workspaceId);
  let newReviews = 0, postsPublished = 0, ranks = 0;

  for (const loc of locations) {
    if (!loc.resourceName) continue;
    for (const r of await fetchReviews(token, loc.resourceName)) {
      const [row] = await db
        .insert(gmbReviews)
        .values({ workspaceId, locationId: loc.id, googleReviewId: r.id, reviewerName: r.reviewer, rating: r.rating, comment: r.comment, replyText: r.reply ?? null, replyStatus: r.reply ? 'published' : 'none' })
        .onConflictDoNothing()
        .returning();
      if (!row) continue; // already known
      newReviews++;
      const { conversationId } = await ingestInboundMessage({
        workspaceId, channel: 'gmb_review', externalId: r.reviewer, senderName: r.reviewer, providerMessageId: `gmb:${r.id}`,
        body: `${'★'.repeat(r.rating)}${'☆'.repeat(5 - r.rating)} ${r.comment}`.trim(),
      });
      await db.update(gmbReviews).set({ conversationId }).where(eq(gmbReviews.id, row.id));
      if (r.reply) continue;

      let draft = '';
      try {
        draft = await complete({ workspaceId, system: 'You write brief, warm, professional replies to Google reviews for a local business.', prompt: `Reply to this ${r.rating}-star review from ${r.reviewer}:\n${r.comment}` });
      } catch { /* no AI available: leave for a human */ }
      if (!draft) continue;

      if (evaluateApprovalRules(approvalRules, { actionType: 'review_reply', starRating: r.rating })) {
        await db.update(gmbReviews).set({ replyText: draft, replyStatus: 'pending_approval' }).where(eq(gmbReviews.id, row.id));
        await db.insert(gmbApprovalRequests).values({ workspaceId, reviewId: row.id });
        await publishWorkspaceEvent(workspaceId, { type: 'gmb.approval_requested', payload: { reviewId: row.id } }).catch(() => {});
      } else {
        await replyToReview(token, loc.resourceName, r.id, draft);
        await db.update(gmbReviews).set({ replyText: draft, replyStatus: 'published' }).where(eq(gmbReviews.id, row.id));
      }
    }

    // Due posts: 'approved' publish now; 'scheduled' publish unless a rule demands approval first.
    const due = await db
      .select()
      .from(gmbPosts)
      .where(and(eq(gmbPosts.workspaceId, workspaceId), eq(gmbPosts.locationId, loc.id), inArray(gmbPosts.status, ['scheduled', 'approved']), lte(gmbPosts.scheduledAt, new Date())));
    for (const p of due) {
      if (p.status === 'scheduled' && evaluateApprovalRules(approvalRules, { actionType: 'post' })) {
        await db.update(gmbPosts).set({ status: 'pending_approval' }).where(eq(gmbPosts.id, p.id));
        await db.insert(gmbApprovalRequests).values({ workspaceId, postId: p.id });
        continue;
      }
      await createLocalPost(token, loc.resourceName, p.body);
      await db.update(gmbPosts).set({ status: 'published' }).where(eq(gmbPosts.id, p.id));
      postsPublished++;
    }

    if (loc.placeId && loc.lat != null && loc.lng != null && loc.trackedKeywords.length) {
      const provider = await createRankProvider(workspaceId);
      for (const keyword of loc.trackedKeywords) {
        const { rank } = await provider.fetchLocalRank({ keyword, lat: loc.lat, lng: loc.lng, placeId: loc.placeId });
        await db.insert(gmbRankSnapshots).values({ workspaceId, locationId: loc.id, keyword, rank });
        ranks++;
      }
    }
    await db.update(gmbLocations).set({ lastSyncedAt: new Date() }).where(eq(gmbLocations.id, loc.id));
  }
  return { newReviews, postsPublished, ranks };
}
