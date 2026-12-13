import { getRedis, newRedis } from './redis';

export const getWorkspaceChannel = (workspaceId: string) => `ws:${workspaceId}:events`;

export async function publishWorkspaceEvent(workspaceId: string, event: { type: string; payload: unknown }): Promise<void> {
  await getRedis().publish(getWorkspaceChannel(workspaceId), JSON.stringify(event));
}

/** Returns an unsubscribe function. Each call uses its own connection. */
export function subscribeWorkspaceEvents(workspaceId: string, onEvent: (ev: string) => void): () => void {
  const sub = newRedis();
  const channel = getWorkspaceChannel(workspaceId);
  sub.on('message', (ch, msg) => ch === channel && onEvent(msg));
  void sub.subscribe(channel).catch(() => sub.disconnect());
  return () => {
    sub.disconnect();
  };
}
