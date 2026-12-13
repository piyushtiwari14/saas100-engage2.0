'use client';
import { useCallback, useEffect, useState } from 'react';

export async function api<T = any>(url: string, init?: RequestInit & { json?: unknown }): Promise<T> {
  const res = await fetch(url, {
    ...init,
    headers: { ...(init?.json !== undefined ? { 'Content-Type': 'application/json' } : {}), ...init?.headers },
    body: init?.json !== undefined ? JSON.stringify(init.json) : init?.body,
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data?.error ?? `Request failed (${res.status})`);
  return data as T;
}

/** Load-on-mount fetch with manual reload. */
export function useApi<T>(url: string) {
  const [data, setData] = useState<T | null>(null);
  const [error, setError] = useState<string | null>(null);
  const reload = useCallback(() => api<T>(url).then((d) => { setData(d); setError(null); }).catch((e) => setError(e.message)), [url]);
  useEffect(() => { void reload(); }, [reload]);
  return { data, error, reload };
}

/** Reload callback whenever the workspace SSE stream emits an event. */
export function useWorkspaceEvents(onEvent: (e: { type: string; payload: any }) => void) {
  useEffect(() => {
    const es = new EventSource('/api/events');
    es.onmessage = (m) => { try { onEvent(JSON.parse(m.data)); } catch {} };
    return () => es.close();
  }, [onEvent]);
}
