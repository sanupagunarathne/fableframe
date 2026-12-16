import type { BookSummary, MergedBook } from './providers.ts';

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
 */
export function mergeKeys(b: BookSummary): string[] {
  const author = b.authors[0] ? surname(b.authors[0]) : '';
  const keys = [`t:${b.language}:${normalizeForMatch(b.title)}:${author}`];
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
