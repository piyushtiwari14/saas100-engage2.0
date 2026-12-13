import { upsertWorkspaceSecret } from '@engage/db';
import { requireSession, requireWorkspaceAccess } from '@/lib/auth/session';
import { readGmbState } from '@/lib/invite';
import { handle, HttpError } from '@/lib/http';

export const GET = handle(async (req: Request) => {
  const u = new URL(req.url);
  const origin = process.env.APP_URL ?? u.origin;
  const state = readGmbState(u.searchParams.get('state') ?? '');
  const code = u.searchParams.get('code');
  if (!state || !code) throw new HttpError(400, 'Invalid OAuth response');
  const { userId } = await requireSession();
  if (userId !== state.userId) throw new HttpError(403, 'Forbidden'); // state must belong to this session
  await requireWorkspaceAccess(userId, state.workspaceId, 'ws_admin');

  const res = await fetch('https://oauth2.googleapis.com/token', {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({ code, client_id: process.env.GOOGLE_CLIENT_ID ?? '', client_secret: process.env.GOOGLE_CLIENT_SECRET ?? '', redirect_uri: `${origin}/api/gmb/callback`, grant_type: 'authorization_code' }),
  });
  const tok = (await res.json().catch(() => ({}))) as { refresh_token?: string };
  if (!res.ok || !tok.refresh_token) throw new HttpError(502, 'Google did not return a refresh token. Remove the app from your Google account permissions and retry.');
  await upsertWorkspaceSecret(state.workspaceId, 'google', 'refresh_token', tok.refresh_token);
  return Response.redirect(`${origin}/gmb?connected=1`, 302);
});
