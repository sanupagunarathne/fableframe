import type { BookSummary, MergedBook } from './providers.ts';
import { looseKey } from './transliterate.ts';

/** Normalizes a title or name for duplicate detection (keeps Sinhala letters). */
export function normalizeForMatch(s: string): string {
  return s
    .normalize('NFC')
    .toLowerCase()
    .replace(/[‌‍]/g, '') // zero-width (non-)joiners
    .replace(/\(.*?\)|\[.*?\]/g, ' ')
    .replace(/[^\p{L}\p{M}\p{N}]+/gu, ' ')
    .replace(/\b(the|a|an)\b/g, ' ')
    .trim()
    .replace(/\s+/g, ' ');
}

function surname(author: string): string {
  const n = normalizeForMatch(author.includes(',') ? author.split(',')[0]! : author.split(/\s+/).at(-1)!);
  return n;
}

/**
 * Duplicate keys for a result: ISBN (when present) and title + author surname.
 * Language is part of the title key so translations are never merged with originals.
 * Sinhala books are compared with a loose cross-script key, because catalogues
 * list them in Sinhala script or in varying romanizations.
 */
export function mergeKeys(b: BookSummary): string[] {
  const norm = (s: string) =>
    b.language === 'si' ? looseKey(s) || normalizeForMatch(s) : normalizeForMatch(s);
  const author = b.authors[0] ? norm(surname(b.authors[0])) : '';
  const keys = [`t:${b.language}:${norm(b.title)}:${author}`];
  for (const isbn of b.isbns ?? []) keys.push(`isbn:${isbn.replace(/[^0-9X]/gi, '')}`);
  return keys;
}

const readRank = { 'in-app': 0, external: 1, none: 2 } as const;

/** Merges duplicate results, preferring a source that can be read in the app. */
export function mergeResults(items: BookSummary[]): MergedBook[] {
  const groups: BookSummary[][] = [];
  const keyToGroup = new Map<string, number>();
  for (const item of items) {
    const keys = mergeKeys(item);
    // Different items from the same provider are different editions or scans:
    // only merge them when they share an ISBN.
    let gi = keys
      .map((k) => ({ k, g: keyToGroup.get(k) }))
      .find(
        ({ k, g }) =>
          g !== undefined && (k.startsWith('isbn:') || !groups[g]!.some((x) => x.provider === item.provider)),
      )?.g;
    if (gi === undefined) {
      gi = groups.length;
      groups.push([]);
    }
    groups[gi]!.push(item);
    for (const k of keys) if (!keyToGroup.has(k)) keyToGroup.set(k, gi);
  }
  return groups.map((sources) => {
    const sorted = [...sources].sort((a, b) => readRank[a.readable] - readRank[b.readable]);
    const primary = { ...sorted[0]! };
    // Fill gaps in the primary record from other sources (never invent values).
    for (const s of sorted.slice(1)) {
      primary.coverUrl ??= s.coverUrl;
      primary.description ??= s.description;
      primary.year ??= s.year;
    }
    return { key: mergeKeys(primary)[0]!, primary, sources: sorted };
  });
}

/**
 * Tidies catalogue-style author names for display:
 * "Doyle, Arthur Conan, Sir, 1859-1930, author" → "Arthur Conan Doyle".
 */
export function cleanAuthorName(name: string): string {
  let n = name
    .replace(/\[.*?\]/g, '')
    .replace(/,?\s*\(?\b(\d{3,4})?\s*-\s*(\d{3,4})?\)?\.?/g, (m) => (/\d/.test(m) ? '' : m))
    .replace(/,?\s*\b(author|editor|translator|compiler|illustrator|sir|ed\.)\b\.?/gi, '')
    .replace(/\s+/g, ' ')
    .replace(/[,;.\s]+$/, '')
    .trim();
  const parts = n.split(/\s*,\s*/);
  if (parts.length === 2 && parts[0] && parts[1] && !/\d/.test(n)) n = `${parts[1]} ${parts[0]}`;
  return n || name.trim();
}
