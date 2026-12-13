import { getWorkspaceSecretPlaintext } from '@engage/db';

export interface ApprovalRule { actionType: string; maxStarRating?: number; requireApproval: boolean }

/** true => a human must approve. A rule with maxStarRating applies at or below that rating (and when rating is unknown). */
export function evaluateApprovalRules(rules: ApprovalRule[], input: { actionType: string; starRating?: number }): boolean {
  return rules.some(
    (r) =>
      r.requireApproval &&
      r.actionType === input.actionType &&
      (r.maxStarRating === undefined || input.starRating === undefined || input.starRating <= r.maxStarRating),
  );
}

const STARS: Record<string, number> = { ONE: 1, TWO: 2, THREE: 3, FOUR: 4, FIVE: 5 };

export interface GoogleReview { id: string; reviewer: string; rating: number; comment: string; reply?: string }

export async function getGoogleAccessToken(workspaceId: string): Promise<string> {
  const refresh = await getWorkspaceSecretPlaintext(workspaceId, 'google', 'refresh_token');
  if (!refresh) throw new Error('Google Business Profile not connected');
  const res = await fetch('https://oauth2.googleapis.com/token', {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({
      client_id: process.env.GOOGLE_CLIENT_ID ?? '',
      client_secret: process.env.GOOGLE_CLIENT_SECRET ?? '',
      refresh_token: refresh,
      grant_type: 'refresh_token',
    }),
  });
  if (!res.ok) throw new Error(`Google token refresh failed: ${res.status}`);
  return ((await res.json()) as { access_token: string }).access_token;
}

/** `locationName` like "accounts/123/locations/456". */
export async function fetchReviews(accessToken: string, locationName: string): Promise<GoogleReview[]> {
  const res = await fetch(`https://mybusiness.googleapis.com/v4/${locationName}/reviews?pageSize=50`, {
    headers: { Authorization: `Bearer ${accessToken}` },
  });
  if (!res.ok) throw new Error(`GBP reviews fetch failed: ${res.status}`);
  const json = (await res.json()) as { reviews?: any[] };
  return (json.reviews ?? []).map((r) => ({
    id: r.reviewId,
    reviewer: r.reviewer?.displayName ?? 'Anonymous',
    rating: STARS[r.starRating] ?? 0,
    comment: r.comment ?? '',
    reply: r.reviewReply?.comment,
  }));
}

export async function replyToReview(accessToken: string, locationName: string, reviewId: string, comment: string): Promise<void> {
  const res = await fetch(`https://mybusiness.googleapis.com/v4/${locationName}/reviews/${reviewId}/reply`, {
    method: 'PUT',
    headers: { Authorization: `Bearer ${accessToken}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({ comment }),
  });
  if (!res.ok) throw new Error(`GBP reply failed: ${res.status}`);
}

export async function createLocalPost(accessToken: string, locationName: string, summary: string): Promise<void> {
  const res = await fetch(`https://mybusiness.googleapis.com/v4/${locationName}/localPosts`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${accessToken}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({ languageCode: 'en', summary, topicType: 'STANDARD' }),
  });
  if (!res.ok) throw new Error(`GBP post failed: ${res.status}`);
}
