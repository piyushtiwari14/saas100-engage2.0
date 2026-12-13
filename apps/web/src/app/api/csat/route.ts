import { timingSafeEqual } from 'node:crypto';
import { conversations, csatRatings, db } from '@engage/db';
import { eq } from 'drizzle-orm';
import { csatToken } from '@/lib/csat';
import { body, handle, HttpError, json } from '@/lib/http';

/** Public: customer submits a 1-5 score using the signed link token emailed after resolution. */
export const POST = handle(async (req: Request) => {
  const { conversationId, token, score, comment } = await body<any>(req);
  const expected = csatToken(String(conversationId ?? ''));
  const ok = typeof token === 'string' && token.length === expected.length && timingSafeEqual(Buffer.from(token), Buffer.from(expected));
  if (!ok) throw new HttpError(403, 'Invalid token');
  if (!Number.isInteger(score) || score < 1 || score > 5) throw new HttpError(400, 'score 1-5');
  const [c] = await db.select({ workspaceId: conversations.workspaceId }).from(conversations).where(eq(conversations.id, conversationId));
  if (!c) throw new HttpError(404, 'Not found');
  const [done] = await db.select({ id: csatRatings.id }).from(csatRatings).where(eq(csatRatings.conversationId, conversationId));
  if (done) throw new HttpError(409, 'Already rated');
  await db.insert(csatRatings).values({ workspaceId: c.workspaceId, conversationId, score, comment: comment ? String(comment).slice(0, 1000) : null });
  return json({ ok: true }, 201);
});
