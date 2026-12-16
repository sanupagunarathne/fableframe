import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import { join } from 'node:path';
import { config } from './config.ts';

/** Small JSON cache on disk with a time-to-live, so identical API calls are not repeated. */
const dir = join(config.cacheDir, 'api');
const memory = new Map<string, { at: number; value: unknown }>();

function fileFor(key: string) {
  return join(dir, createHash('sha1').update(key).digest('hex') + '.json');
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
      entry = JSON.parse(await readFile(fileFor(key), 'utf8'));
      if (entry) memory.set(key, entry);
    } catch {
      /* no cached copy */
    }
  }
  if (entry && now - entry.at < ttlMs) return { value: entry.value as T, cached: true };
  try {
    const value = await load();
    entry = { at: now, value };
    memory.set(key, entry);
    await mkdir(dir, { recursive: true });
    await writeFile(fileFor(key), JSON.stringify(entry));
    return { value, cached: false };
  } catch (err) {
    // Provider failed: fall back to an expired copy, flagged as stale.
    if (entry) return { value: entry.value as T, cached: true, stale: true };
    throw err;
  }
}
