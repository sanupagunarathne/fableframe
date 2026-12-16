import { readFileSync, existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { join, dirname } from 'node:path';

export const ROOT = join(dirname(fileURLToPath(import.meta.url)), '../..');

/** Minimal .env loader (avoids a dependency). Real environment variables win. */
function loadDotEnv() {
  const file = join(ROOT, '.env');
  if (!existsSync(file)) return;
  for (const line of readFileSync(file, 'utf8').split('\n')) {
    const m = line.match(/^\s*([A-Z0-9_]+)\s*=\s*(.*?)\s*$/);
    if (m && process.env[m[1]!] === undefined) process.env[m[1]!] = m[2]!.replace(/^['"]|['"]$/g, '');
  }
}
loadDotEnv();

export const config = {
  port: Number(process.env.FABLEFRAME_PORT ?? 5174),
  cacheDir: process.env.FABLEFRAME_CACHE_DIR || join(ROOT, '.cache'),
  googleBooksKey: process.env.GOOGLE_BOOKS_API_KEY || undefined,
  tmdbToken: process.env.TMDB_READ_TOKEN || undefined,
  /** TMDB API base; only changed for testing against a local stand-in server. */
  tmdbApiBase: process.env.TMDB_API_BASE || 'https://api.themoviedb.org/3',
  /** Country used for "where to watch" information (ISO 3166-1), default Sri Lanka. */
  watchRegion: (process.env.FABLEFRAME_WATCH_REGION || 'LK').toUpperCase(),
  /**
   * Wikimedia asks API clients for a descriptive User-Agent with contact details.
   * Set FABLEFRAME_CONTACT (e.g. an email or URL) in .env; it is sent only to providers.
   */
  userAgent: `Fableframe/0.1 (personal local reading app${process.env.FABLEFRAME_CONTACT ? `; ${process.env.FABLEFRAME_CONTACT}` : ''})`,
};
