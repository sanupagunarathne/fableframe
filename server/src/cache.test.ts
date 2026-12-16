import { mkdir, readdir, utimes, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { cached, clearMemoryCache, MAX_AGE_MS, MEMORY_LIMIT, pruneCache } from './cache.ts';
import { config } from './config.ts';

const dir = join(config.cacheDir, 'api');
let n = 0;
const key = () => `test-key-${++n}`;

beforeEach(() => clearMemoryCache());

describe('cached', () => {
  it('uses the test cache folder, never the real one', () => {
    expect(config.cacheDir).toMatch(/fableframe-test-/);
  });

  it('loads once within the time-to-live', async () => {
    const k = key();
    const load = vi.fn().mockResolvedValue(42);
    expect(await cached(k, 60_000, load)).toEqual({ value: 42, cached: false });
    expect(await cached(k, 60_000, load)).toEqual({ value: 42, cached: true });
    expect(load).toHaveBeenCalledTimes(1);
  });

  it('reads the copy on disk after a restart (memory cleared)', async () => {
    const k = key();
    await cached(k, 60_000, async () => 'saved');
    clearMemoryCache();
    const load = vi.fn();
    expect((await cached(k, 60_000, load)).value).toBe('saved');
    expect(load).not.toHaveBeenCalled();
  });

  it('falls back to an expired copy when the provider fails, flagged stale', async () => {
    const k = key();
    await cached(k, 60_000, async () => 'old');
    const r = await cached(k, 0, async () => Promise.reject(new Error('down')));
    expect(r).toEqual({ value: 'old', cached: true, stale: true });
  });

  it('passes the error on when there is no copy', async () => {
    await expect(cached(key(), 60_000, async () => Promise.reject(new Error('down')))).rejects.toThrow(
      'down',
    );
  });

  it('treats a damaged cache file as missing', async () => {
    const k = key();
    await cached(k, 60_000, async () => 'x');
    for (const f of await readdir(dir)) await writeFile(join(dir, f), '{damaged');
    clearMemoryCache();
    expect(await cached(k, 60_000, async () => 'fresh')).toEqual({ value: 'fresh', cached: false });
  });

  it('keeps memory bounded', async () => {
    const load = vi.fn(async () => 1);
    const first = key();
    await cached(first, 60_000, load);
    for (let i = 0; i < MEMORY_LIMIT; i++) await cached(key(), 60_000, load);
    // The first key was evicted from memory but is still served from disk.
    const again = vi.fn();
    expect((await cached(first, 60_000, again)).cached).toBe(true);
    expect(again).not.toHaveBeenCalled();
  });
});

describe('pruneCache', () => {
  it('removes files older than the maximum age and keeps recent ones', async () => {
    await mkdir(dir, { recursive: true });
    const old = join(dir, 'old-entry.json');
    await writeFile(old, '{}');
    const past = (Date.now() - MAX_AGE_MS - 60_000) / 1000;
    await utimes(old, past, past);
    const before = (await readdir(dir)).length;
    expect(await pruneCache()).toBe(1);
    const after = await readdir(dir);
    expect(after).not.toContain('old-entry.json');
    expect(after.length).toBe(before - 1);
  });
});
