import http from 'node:http';
import type { AddressInfo } from 'node:net';
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import { fetchAllowedFile, fetchJson, hostAllowed, ProviderError } from './http.ts';

// A local server that answers slowly, with a rate limit, or with an error.
let base = '';
const server = http.createServer((req, res) => {
  if (req.url === '/slow') return void setTimeout(() => res.end('{}'), 2000);
  if (req.url === '/429') return void res.writeHead(429).end();
  if (req.url === '/404') return void res.writeHead(404).end();
  if (req.url === '/html') return void res.writeHead(200, { 'content-type': 'text/html' }).end('<html>');
  res.writeHead(200, { 'content-type': 'application/json' }).end('{"ok":true}');
});
beforeAll(async () => {
  server.listen(0, '127.0.0.1');
  await new Promise((r) => server.once('listening', r));
  base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
});
afterAll(() => {
  server.closeAllConnections();
  server.close();
});
afterEach(() => vi.unstubAllGlobals());

describe('fetchJson', () => {
  it('returns parsed JSON', async () => {
    expect(await fetchJson(`${base}/ok`)).toEqual({ ok: true });
  });
  it('gives up after the timeout', async () => {
    const t0 = Date.now();
    await expect(fetchJson(`${base}/slow`, { timeoutMs: 150 })).rejects.toThrow(/timeout|aborted/i);
    expect(Date.now() - t0).toBeLessThan(1500);
  });
  it('names rate limits', async () => {
    await expect(fetchJson(`${base}/429`)).rejects.toMatchObject({ status: 429, message: /rate limit/ });
  });
  it('reports HTTP errors with their status', async () => {
    await expect(fetchJson(`${base}/404`)).rejects.toBeInstanceOf(ProviderError);
  });
  it('rejects a body that is not JSON', async () => {
    await expect(fetchJson(`${base}/html`)).rejects.toThrow();
  });
});

describe('hostAllowed', () => {
  const ok = (u: string) => hostAllowed(new URL(u), ['archive.org']);
  it('allows the host and its subdomains over https only', () => {
    expect(ok('https://archive.org/x')).toBe(true);
    expect(ok('https://ia800.us.archive.org/x')).toBe(true);
    expect(ok('http://archive.org/x')).toBe(false);
    expect(ok('https://evilarchive.org/x')).toBe(false);
    expect(ok('https://archive.org.evil.com/x')).toBe(false);
  });
});

describe('fetchAllowedFile', () => {
  const respond = (...responses: Response[]) => {
    const fn = vi.fn();
    for (const r of responses) fn.mockResolvedValueOnce(r);
    vi.stubGlobal('fetch', fn);
    return fn;
  };
  const redirect = (to: string) => new Response(null, { status: 302, headers: { location: to } });
  const file = (type: string, length?: number) =>
    new Response('%PDF-1.4', {
      headers: { 'content-type': type, ...(length ? { 'content-length': String(length) } : {}) },
    });

  it('follows redirects between allowed hosts', async () => {
    const fn = respond(redirect('https://ia800.us.archive.org/f.pdf'), file('application/pdf'));
    const r = await fetchAllowedFile('https://archive.org/download/x/f.pdf', ['archive.org']);
    expect(r.contentType).toBe('application/pdf');
    expect(fn).toHaveBeenCalledTimes(2);
  });
  it('refuses a redirect to another host (not an open proxy)', async () => {
    respond(redirect('https://evil.example/steal'));
    await expect(fetchAllowedFile('https://archive.org/f', ['archive.org'])).rejects.toMatchObject({
      status: 403,
    });
  });
  it('refuses a start URL outside the allowlist without fetching', async () => {
    const fn = respond();
    await expect(fetchAllowedFile('https://evil.example/f', ['archive.org'])).rejects.toThrow(
      /not permitted/,
    );
    expect(fn).not.toHaveBeenCalled();
  });
  it('stops redirect loops', async () => {
    respond(...Array.from({ length: 7 }, () => redirect('https://archive.org/again')));
    await expect(fetchAllowedFile('https://archive.org/f', ['archive.org'])).rejects.toMatchObject({
      status: 508,
    });
  });
  it('checks the content type', async () => {
    respond(file('text/html'));
    await expect(
      fetchAllowedFile('https://archive.org/f', ['archive.org'], { accept: /pdf/ }),
    ).rejects.toMatchObject({ status: 415 });
  });
  it('refuses files over the size limit', async () => {
    respond(file('application/pdf', 500));
    await expect(
      fetchAllowedFile('https://archive.org/f', ['archive.org'], { maxBytes: 100 }),
    ).rejects.toMatchObject({ status: 413 });
  });
  it('reports broken URLs', async () => {
    respond(new Response(null, { status: 404 }));
    await expect(fetchAllowedFile('https://archive.org/f', ['archive.org'])).rejects.toMatchObject({
      status: 404,
    });
  });
});
