import { and, eq } from 'drizzle-orm';
import { db, mcpTools } from '@engage/db';

export async function registerWorkspaceMcpTools(workspaceId: string): Promise<Array<{ name: string; description: string }>> {
  const rows = await db.select().from(mcpTools).where(eq(mcpTools.workspaceId, workspaceId));
  return rows.map((r) => ({ name: r.name, description: String((r.config as any)?.description ?? `${r.kind} tool`) }));
}

/** Calls a webhook tool (config.url) or an MCP server over streamable-HTTP JSON-RPC (config.url). */
export async function callWorkspaceTool(workspaceId: string, name: string, args: Record<string, unknown>): Promise<unknown> {
  const [tool] = await db.select().from(mcpTools).where(and(eq(mcpTools.workspaceId, workspaceId), eq(mcpTools.name, name)));
  if (!tool) throw new Error(`Unknown tool: ${name}`);
  const cfg = tool.config as { url?: string; headers?: Record<string, string> };
  if (!cfg.url) throw new Error(`Tool ${name} has no url`);
  const url = new URL(cfg.url);
  if (!['http:', 'https:'].includes(url.protocol)) throw new Error('Tool url must be http(s)');
  const body =
    tool.kind === 'mcp'
      ? { jsonrpc: '2.0', id: 1, method: 'tools/call', params: { name, arguments: args } }
      : args;
  const res = await fetch(url, {
    method: 'POST',
    headers: { 'content-type': 'application/json', accept: 'application/json', ...(cfg.headers ?? {}) },
    body: JSON.stringify(body),
    signal: AbortSignal.timeout(15_000),
  });
  if (!res.ok) throw new Error(`Tool ${name} failed: ${res.status}`);
  return res.json();
}
