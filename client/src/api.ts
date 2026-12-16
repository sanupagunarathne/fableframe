import type { SearchResponse } from '@shared/providers.ts';

export async function searchBooks(
  q: string,
  lang: 'si' | 'en' | 'all',
  signal?: AbortSignal,
): Promise<SearchResponse> {
  const res = await fetch(`/api/books/search?q=${encodeURIComponent(q)}&lang=${lang}`, { signal });
  if (!res.ok)
    throw new Error((await res.json().catch(() => ({}))).error ?? `Search failed (HTTP ${res.status})`);
  return res.json();
}
