import { subscribeWorkspaceEvents } from '@engage/channels';
import { workspaceContext } from '@/lib/auth/session';
import { handle } from '@/lib/http';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

/** SSE stream of this workspace's Redis channel. Membership verified before subscribing. */
export const GET = handle(async (req: Request) => {
  const { workspaceId } = await workspaceContext('read');
  const enc = new TextEncoder();
  let unsub = () => {};
  let ping: ReturnType<typeof setInterval>;
  const stream = new ReadableStream({
    start(controller) {
      controller.enqueue(enc.encode(': connected\n\n'));
      unsub = subscribeWorkspaceEvents(workspaceId, (ev) => controller.enqueue(enc.encode(`data: ${ev}\n\n`)));
      ping = setInterval(() => controller.enqueue(enc.encode(': ping\n\n')), 25_000);
      req.signal.addEventListener('abort', () => { clearInterval(ping); unsub(); try { controller.close(); } catch {} });
    },
    cancel() { clearInterval(ping); unsub(); },
  });
  return new Response(stream, { headers: { 'Content-Type': 'text/event-stream', 'Cache-Control': 'no-cache, no-transform', Connection: 'keep-alive', 'X-Accel-Buffering': 'no' } });
});
