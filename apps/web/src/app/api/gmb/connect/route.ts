import { workspaceContext } from '@/lib/auth/session';
import { makeGmbState } from '@/lib/invite';
import { handle, HttpError } from '@/lib/http';

/** Starts Google OAuth for the active workspace. State is an HMAC token binding workspace + user. */
export const GET = handle(async (req: Request) => {
  const { workspaceId, userId } = await workspaceContext('manage_workspace', 'ws_admin');
  if (!process.env.GOOGLE_CLIENT_ID) throw new HttpError(503, 'Google OAuth is not configured');
  const origin = process.env.APP_URL ?? new URL(req.url).origin;
  const u = new URL('https://accounts.google.com/o/oauth2/v2/auth');
  u.search = new URLSearchParams({
    client_id: process.env.GOOGLE_CLIENT_ID, redirect_uri: `${origin}/api/gmb/callback`, response_type: 'code',
    scope: 'https://www.googleapis.com/auth/business.manage', access_type: 'offline', prompt: 'consent', state: makeGmbState(workspaceId, userId),
  }).toString();
  return Response.redirect(u.toString(), 302);
});
