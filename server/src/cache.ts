import { mkdir, readdir, readFile, stat, unlink, writeFile } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import { join } from 'node:path';
import { config } from './config.ts';

/**
 * Small JSON cache on disk with a time-to-live, so identical API calls are not
 * repeated. Expired copies are kept for a while as a fallback when a provider
 * is down, then removed by `pruneCache` (run at startup).
 */
const dir = join(config.cacheDir, 'api');
const memory = new Map<string, { at: number; value: unknown }>();

/** Entries kept in memory; older ones are still on disk. */
export const MEMORY_LIMIT = 500;
/** Files older than this are deleted, even as fallbacks. */
export const MAX_AGE_MS = 30 * 24 * 60 * 60 * 1000;
/** Total size of the API cache on disk. */
export const MAX_BYTES = 200 * 1024 * 1024;

function fileFor(key: string) {
  return join(dir, createHash('sha1').update(key).digest('hex') + '.json');
}

function remember(key: string, entry: { at: number; value: unknown }) {
  // A Map keeps insertion order: re-inserting moves the key to the end, so the
  // first key is always the least recently used.
  memory.delete(key);
  memory.set(key, entry);
  while (memory.size > MEMORY_LIMIT) memory.delete(memory.keys().next().value!);
}

export async function cached<T>(
  key: string,
  ttlMs: number,
  load: () => Promise<T>,
): Promise<{ value: T; cached: boolean; stale?: boolean }> {
  const now = Date.now();
  let entry = memory.get(key);
  if (!entry) {
    try {
      const parsed = JSON.parse(await readFile(fileFor(key), 'utf8'));
      if (parsed && typeof parsed.at === 'number') entry = parsed;
    } catch {
      /* no cached copy, or a damaged file: treat as missing */
    }
  }
  if (entry) remember(key, entry);
  if (entry && now - entry.at < ttlMs) return { value: entry.value as T, cached: true };
  let value: T;
  try {
    value = await load();
  } catch (err) {
    // Provider failed: fall back to an expired copy, flagged as stale.
    if (entry) return { value: entry.value as T, cached: true, stale: true };
    throw err;
  }
  entry = { at: now, value };
  remember(key, entry);
  try {
    await mkdir(dir, { recursive: true });
    await writeFile(fileFor(key), JSON.stringify(entry));
  } catch {
    /* disk full or read-only: the answer is still good, just not saved */
  }
  return { value, cached: false };
}

/** Deletes cache files older than MAX_AGE_MS, then the oldest until under MAX_BYTES. Returns the count. */
export async function pruneCache(now = Date.now()): Promise<number> {
  let names: string[];
  try {
    names = (await readdir(dir)).filter((n) => n.endsWith('.json'));
  } catch {
    return 0;
  }
  const files = (
    await Promise.all(
      names.map(async (n) => {
        const s = await stat(join(dir, n)).catch(() => null);
        return s && { path: join(dir, n), size: s.size, at: s.mtimeMs };
      }),
    )
  )
    .filter((f) => f !== null)
    .sort((a, b) => a.at - b.at);
  let total = files.reduce((n, f) => n + f.size, 0);
  let removed = 0;
  for (const f of files) {
    if (now - f.at <= MAX_AGE_MS && total <= MAX_BYTES) break;
    await unlink(f.path).catch(() => {});
    total -= f.size;
    removed++;
  }
  return removed;
}

/** For tests: forget in-memory entries. */
export function clearMemoryCache() {
  memory.clear();
}
