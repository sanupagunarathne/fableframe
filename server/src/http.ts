import { config } from './config.ts';

export class ProviderError extends Error {
  constructor(
    message: string,
    public status?: number,
  ) {
    super(message);
  }
}

export async function fetchJson<T>(url: string, init: RequestInit & { timeoutMs?: number } = {}): Promise<T> {
  const res = await fetch(url, {
    ...init,
    headers: { 'User-Agent': config.userAgent, Accept: 'application/json', ...init.headers },
    signal: AbortSignal.timeout(init.timeoutMs ?? 15000),
  });
  if (!res.ok) {
    const hint = res.status === 429 ? 'rate limit or daily quota reached' : res.statusText;
    throw new ProviderError(`HTTP ${res.status} (${hint})`, res.status);
  }
  return (await res.json()) as T;
}

/** Host-suffix allowlist check, e.g. "archive.org" allows "ia800.us.archive.org". */
export function hostAllowed(url: URL, allowed: string[]): boolean {
  return (
    url.protocol === 'https:' && allowed.some((h) => url.hostname === h || url.hostname.endsWith('.' + h))
  );
}

/**
 * Fetches a file from an allowlisted host. Redirects are followed manually so
 * every hop is checked: this is not an open proxy.
 */
export async function fetchAllowedFile(
  start: string,
  allowedHosts: string[],
  { maxBytes = 150 * 1024 * 1024, accept }: { maxBytes?: number; accept?: RegExp } = {},
): Promise<{ body: ReadableStream<Uint8Array>; contentType: string; length?: number }> {
  let url = new URL(start);
  for (let hop = 0; hop < 6; hop++) {
    if (!hostAllowed(url, allowedHosts)) throw new ProviderError(`Host not permitted: ${url.hostname}`, 403);
    const res = await fetch(url, {
      redirect: 'manual',
      headers: { 'User-Agent': config.userAgent },
      signal: AbortSignal.timeout(60000),
    });
    if (res.status >= 300 && res.status < 400 && res.headers.get('location')) {
      url = new URL(res.headers.get('location')!, url);
      continue;
    }
    if (!res.ok || !res.body) throw new ProviderError(`HTTP ${res.status} fetching file`, res.status);
    const contentType = res.headers.get('content-type') ?? 'application/octet-stream';
    if (accept && !accept.test(contentType))
      throw new ProviderError(`Unexpected content type ${contentType}`, 415);
    const length = Number(res.headers.get('content-length')) || undefined;
    if (length && length > maxBytes) throw new ProviderError('File too large', 413);
    return { body: res.body, contentType, length };
  }
  throw new ProviderError('Too many redirects', 508);
}
