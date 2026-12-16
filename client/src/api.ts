import type { BookDetails, SearchField, SearchResponse } from '@shared/providers.ts';

async function getJson<T>(url: string, signal?: AbortSignal): Promise<T> {
  const res = await fetch(url, { signal });
  if (!res.ok)
    throw new Error((await res.json().catch(() => ({}))).error ?? `Request failed (HTTP ${res.status})`);
  return res.json();
}

/**
 * Results are kept in memory for the session so that going back to a result
 * list is instant. The backend has its own longer cache.
 */
const memo = new Map<string, Promise<SearchResponse>>();
function remember(url: string, signal?: AbortSignal) {
  let p = memo.get(url);
  if (!p) {
    p = getJson<SearchResponse>(url, signal);
    memo.set(url, p);
    p.catch(() => memo.delete(url));
  }
  return p;
}

export function searchBooks(
  q: string,
  lang: 'si' | 'en' | 'all',
  by: SearchField = 'any',
  signal?: AbortSignal,
): Promise<SearchResponse> {
  return remember(`/api/books/search?q=${encodeURIComponent(q)}&lang=${lang}&by=${by}`, signal);
}

export function browseCategory(id: string, signal?: AbortSignal): Promise<SearchResponse> {
  return remember(`/api/books/browse/${encodeURIComponent(id)}`, signal);
}

export function bookDetails(provider: string, id: string, signal?: AbortSignal): Promise<BookDetails> {
  return getJson(`/api/books/${encodeURIComponent(provider)}/details?id=${encodeURIComponent(id)}`, signal);
}
