import { listWorkspaceSecretHints, upsertWorkspaceSecret } from '@engage/db';
import { workspaceContext } from '@/lib/auth/session';
import { ALLOWED } from '@/lib/secret-keys';
import { body, handle, HttpError, json } from '@/lib/http';

// GET returns masked hints only: ciphertext is never selected.
export const GET = handle(async () => {
  const { workspaceId } = await workspaceContext('manage_workspace', 'ws_admin');
  return json({ secrets: await listWorkspaceSecretHints(workspaceId), allowed: ALLOWED });
});

export const PUT = handle(async (req: Request) => {
  const { workspaceId } = await workspaceContext('manage_workspace', 'ws_admin');
  const { provider, keyName, value } = await body<{ provider?: string; keyName?: string; value?: string }>(req);
  if (!provider || !keyName || !ALLOWED[provider]?.includes(keyName)) throw new HttpError(400, 'Unsupported provider/key');
  if (!value || value.length > 4096) throw new HttpError(400, 'value required');
  const { id, hint } = await upsertWorkspaceSecret(workspaceId, provider, keyName, value);
  return json({ id, provider, keyName, hint });
});
