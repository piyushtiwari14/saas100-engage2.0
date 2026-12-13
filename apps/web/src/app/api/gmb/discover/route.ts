import { discoverLocations, getGoogleAccessToken } from '@engage/channels';
import { workspaceContext } from '@/lib/auth/session';
import { handle, HttpError, json } from '@/lib/http';

export const GET = handle(async () => {
  const { workspaceId } = await workspaceContext('manage_workspace', 'ws_admin');
  try { return json({ locations: await discoverLocations(await getGoogleAccessToken(workspaceId)) }); }
  catch (e) { throw new HttpError(502, (e as Error).message); }
});
