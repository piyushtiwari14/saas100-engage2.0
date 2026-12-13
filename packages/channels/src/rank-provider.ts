import { createHash } from 'node:crypto';
import { getWorkspaceSecretPlaintext } from '@engage/db';

export interface RankInput { keyword: string; lat: number; lng: number; placeId: string }
export interface RankProvider {
  fetchLocalRank(input: RankInput): Promise<{ rank: number | null }>;
}

/** Deterministic fake for local dev/tests. */
export class MockRankProvider implements RankProvider {
  async fetchLocalRank(i: RankInput) {
    const n = createHash('sha1').update(`${i.keyword}|${i.placeId}`).digest()[0]!;
    return { rank: n % 10 === 0 ? null : (n % 20) + 1 };
  }
}

export class SerpApiProvider implements RankProvider {
  constructor(private apiKey: string) {}
  async fetchLocalRank(i: RankInput) {
    const u = new URL('https://serpapi.com/search.json');
    u.search = new URLSearchParams({ engine: 'google_maps', q: i.keyword, ll: `@${i.lat},${i.lng},14z`, type: 'search', api_key: this.apiKey }).toString();
    const res = await fetch(u);
    if (!res.ok) throw new Error(`SerpApi failed: ${res.status}`);
    const results = ((await res.json()) as { local_results?: Array<{ place_id: string }> }).local_results ?? [];
    const idx = results.findIndex((r) => r.place_id === i.placeId);
    return { rank: idx < 0 ? null : idx + 1 };
  }
}

export class DataForSeoProvider implements RankProvider {
  constructor(private login: string, private password: string) {}
  async fetchLocalRank(i: RankInput) {
    const res = await fetch('https://api.dataforseo.com/v3/serp/google/maps/live/advanced', {
      method: 'POST',
      headers: {
        Authorization: 'Basic ' + Buffer.from(`${this.login}:${this.password}`).toString('base64'),
        'Content-Type': 'application/json',
      },
      body: JSON.stringify([{ keyword: i.keyword, location_coordinate: `${i.lat},${i.lng},14`, language_code: 'en' }]),
    });
    if (!res.ok) throw new Error(`DataForSEO failed: ${res.status}`);
    const items: Array<{ place_id?: string; rank_group?: number }> = ((await res.json()) as any)?.tasks?.[0]?.result?.[0]?.items ?? [];
    return { rank: items.find((x) => x.place_id === i.placeId)?.rank_group ?? null };
  }
}

/** BYO workspace key wins, then platform env keys, else mock. */
export async function createRankProvider(workspaceId: string): Promise<RankProvider> {
  const serp = (await getWorkspaceSecretPlaintext(workspaceId, 'serpapi', 'api_key')) ?? process.env.SERPAPI_KEY;
  if (serp) return new SerpApiProvider(serp);
  const login = (await getWorkspaceSecretPlaintext(workspaceId, 'dataforseo', 'login')) ?? process.env.DATAFORSEO_LOGIN;
  const pass = (await getWorkspaceSecretPlaintext(workspaceId, 'dataforseo', 'password')) ?? process.env.DATAFORSEO_PASSWORD;
  if (login && pass) return new DataForSeoProvider(login, pass);
  return new MockRankProvider();
}
