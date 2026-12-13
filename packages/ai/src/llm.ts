import { and, eq } from 'drizzle-orm';
import { notifyQuotaWarning } from '@engage/channels';
import { assertQuotaAvailable, db, getWorkspaceSecretPlaintext, recordUsageEvent, workspaces } from '@engage/db';

export class AiQuotaError extends Error {}

type Provider = 'openai' | 'anthropic' | 'gemini';
export const providerFor = (model: string): Provider =>
  model.startsWith('claude') ? 'anthropic' : model.startsWith('gemini') ? 'gemini' : 'openai';

const PLATFORM_KEY: Record<Provider, string | undefined> = {
  get openai() { return process.env.OPENAI_API_KEY; },
  get anthropic() { return process.env.ANTHROPIC_API_KEY; },
  get gemini() { return process.env.GEMINI_API_KEY; },
};

async function orgIdOf(workspaceId: string): Promise<string> {
  const [w] = await db.select({ o: workspaces.organizationId }).from(workspaces).where(eq(workspaces.id, workspaceId));
  if (!w) throw new Error('Workspace not found');
  return w.o;
}

/** BYOK key first (no platform credits consumed); else platform env key with quota enforcement. */
async function resolveKey(workspaceId: string, provider: Provider) {
  const byok = await getWorkspaceSecretPlaintext(workspaceId, provider, 'api_key');
  if (byok) return { key: byok, fundingSource: 'byok' as const };
  const key = PLATFORM_KEY[provider];
  if (!key) throw new Error(`No ${provider} key configured (set a workspace key or platform key)`);
  return { key, fundingSource: 'platform' as const };
}

export const creditsFor = (totalTokens: number) => Math.max(1, Math.ceil(totalTokens / 1000));

async function guarded<T>(workspaceId: string, provider: Provider, call: (key: string) => Promise<{ out: T; tokens: number }>): Promise<T> {
  const { key, fundingSource } = await resolveKey(workspaceId, provider);
  const orgId = await orgIdOf(workspaceId);
  if (fundingSource === 'platform') {
    const q = await assertQuotaAvailable(orgId, 'ai_credits', 1);
    if (!q.allowed) throw new AiQuotaError('AI credit quota exhausted');
  }
  const { out, tokens } = await call(key);
  await recordUsageEvent({ orgId, workspaceId, resource: 'ai_credits', quantity: creditsFor(tokens), fundingSource });
  if (fundingSource === 'platform') await notifyQuotaWarning(orgId, workspaceId, 'ai_credits');
  return out;
}

export function complete(input: { workspaceId: string; model?: string; system?: string; prompt: string }): Promise<string> {
  const model = input.model || 'gpt-4o-mini';
  const provider = providerFor(model);
  return guarded(input.workspaceId, provider, async (key) => {
    if (provider === 'gemini') {
      const res = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent`, {
        method: 'POST',
        headers: { 'x-goog-api-key': key, 'content-type': 'application/json' },
        body: JSON.stringify({
          ...(input.system ? { systemInstruction: { parts: [{ text: input.system }] } } : {}),
          contents: [{ role: 'user', parts: [{ text: input.prompt }] }],
        }),
      });
      if (!res.ok) throw new Error(`Gemini error ${res.status}`);
      const j: any = await res.json();
      const text = (j.candidates?.[0]?.content?.parts ?? []).map((x: any) => x.text ?? '').join('');
      return { out: text, tokens: j.usageMetadata?.totalTokenCount ?? 0 };
    }
    if (provider === 'anthropic') {
      const res = await fetch('https://api.anthropic.com/v1/messages', {
        method: 'POST',
        headers: { 'x-api-key': key, 'anthropic-version': '2023-06-01', 'content-type': 'application/json' },
        body: JSON.stringify({ model, max_tokens: 1024, system: input.system, messages: [{ role: 'user', content: input.prompt }] }),
      });
      if (!res.ok) throw new Error(`Anthropic error ${res.status}`);
      const j: any = await res.json();
      return { out: String(j.content?.[0]?.text ?? ''), tokens: (j.usage?.input_tokens ?? 0) + (j.usage?.output_tokens ?? 0) };
    }
    const res = await fetch('https://api.openai.com/v1/chat/completions', {
      method: 'POST',
      headers: { Authorization: `Bearer ${key}`, 'content-type': 'application/json' },
      body: JSON.stringify({
        model,
        messages: [...(input.system ? [{ role: 'system', content: input.system }] : []), { role: 'user', content: input.prompt }],
      }),
    });
    if (!res.ok) throw new Error(`OpenAI error ${res.status}`);
    const j: any = await res.json();
    return { out: String(j.choices?.[0]?.message?.content ?? ''), tokens: j.usage?.total_tokens ?? 0 };
  });
}

export type EmbeddingProvider = 'openai' | 'gemini';

/** Always 1536-dim to match knowledge_chunks.embedding. */
export function embed(workspaceId: string, texts: string[], provider: EmbeddingProvider = 'openai'): Promise<number[][]> {
  return guarded(workspaceId, provider, async (key) => {
    if (provider === 'gemini') {
      const res = await fetch('https://generativelanguage.googleapis.com/v1beta/models/gemini-embedding-001:batchEmbedContents', {
        method: 'POST',
        headers: { 'x-goog-api-key': key, 'content-type': 'application/json' },
        body: JSON.stringify({
          requests: texts.map((t) => ({ model: 'models/gemini-embedding-001', content: { parts: [{ text: t }] }, outputDimensionality: 1536 })),
        }),
      });
      if (!res.ok) throw new Error(`Gemini embeddings error ${res.status}`);
      const j: any = await res.json();
      // Gemini returns no token usage for embeddings; estimate from characters.
      return { out: (j.embeddings as Array<{ values: number[] }>).map((e) => e.values), tokens: Math.ceil(texts.join('').length / 4) };
    }
    const res = await fetch('https://api.openai.com/v1/embeddings', {
      method: 'POST',
      headers: { Authorization: `Bearer ${key}`, 'content-type': 'application/json' },
      body: JSON.stringify({ model: 'text-embedding-3-small', input: texts }),
    });
    if (!res.ok) throw new Error(`Embeddings error ${res.status}`);
    const j: any = await res.json();
    return { out: (j.data as Array<{ embedding: number[] }>).map((d) => d.embedding), tokens: j.usage?.total_tokens ?? 0 };
  });
}
