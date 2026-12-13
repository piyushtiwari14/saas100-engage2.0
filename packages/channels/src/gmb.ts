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

export interface DiscoveredLocation { resourceName: string; title: string; placeId?: string; lat?: number; lng?: number }

/** Lists locations across the connected Google accounts (Account Management + Business Information APIs). */
export async function discoverLocations(accessToken: string): Promise<DiscoveredLocation[]> {
  const h = { Authorization: `Bearer ${accessToken}` };
  const acc = await fetch('https://mybusinessaccountmanagement.googleapis.com/v1/accounts', { headers: h });
  if (!acc.ok) throw new Error(`GBP accounts fetch failed: ${acc.status}`);
  const out: DiscoveredLocation[] = [];
  for (const a of ((await acc.json()) as { accounts?: Array<{ name: string }> }).accounts ?? []) {
    const r = await fetch(`https://mybusinessbusinessinformation.googleapis.com/v1/${a.name}/locations?readMask=name,title,latlng,metadata&pageSize=100`, { headers: h });
    if (!r.ok) continue;
    for (const l of ((await r.json()) as { locations?: any[] }).locations ?? []) {
      out.push({ resourceName: `${a.name}/${l.name}`, title: l.title, placeId: l.metadata?.placeId, lat: l.latlng?.latitude, lng: l.latlng?.longitude });
    }
  }
  return out;
}
