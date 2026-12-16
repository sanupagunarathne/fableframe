import { describe, expect, it } from 'vitest';
import { cleanAuthorName, mergeResults, normalizeForMatch } from './merge.ts';
import type { BookSummary } from './providers.ts';

const base = (p: Partial<BookSummary>): BookSummary => ({
  provider: 'x',
  providerItemId: '1',
  title: 'T',
  authors: [],
  language: 'en',
  readable: 'none',
  ...p,
});

describe('normalizeForMatch', () => {
  it('keeps Sinhala letters and strips joiners and punctuation', () => {
    expect(normalizeForMatch('මඩොල්‍ දූව!')).toBe('මඩොල් දූව');
    expect(normalizeForMatch('The Great Gatsby (Illustrated)')).toBe('great gatsby');
  });
});

describe('mergeResults', () => {
  it('merges the same work from two providers and prefers the readable one', () => {
    const r = mergeResults([
      base({
        provider: 'openlibrary',
        title: 'Pride and Prejudice',
        authors: ['Jane Austen'],
        readable: 'external',
      }),
      base({
        provider: 'gutendex',
        title: 'Pride and prejudice',
        authors: ['Austen, Jane'],
        readable: 'in-app',
      }),
    ]);
    expect(r).toHaveLength(1);
    expect(r[0]!.primary.provider).toBe('gutendex');
    expect(r[0]!.sources).toHaveLength(2);
  });

  it('never merges translations (different language)', () => {
    const r = mergeResults([
      base({ title: 'Madol Doova', authors: ['Martin Wickramasinghe'], language: 'en' }),
      base({ title: 'Madol Doova', authors: ['Martin Wickramasinghe'], language: 'si' }),
    ]);
    expect(r).toHaveLength(2);
  });

  it('merges by ISBN', () => {
    const r = mergeResults([
      base({ title: 'A', isbns: ['978-0-14-143951-8'] }),
      base({ title: 'A different subtitle', isbns: ['9780141439518'] }),
    ]);
    expect(r).toHaveLength(1);
  });
});

describe('mergeResults editions', () => {
  it('keeps separate scans from the same provider apart', () => {
    const r = mergeResults([
      base({ provider: 'ia', providerItemId: 'a', title: 'Pride and Prejudice', authors: ['Jane Austen'] }),
      base({ provider: 'ia', providerItemId: 'b', title: 'Pride and Prejudice', authors: ['Jane Austen'] }),
      base({ provider: 'ol', title: 'Pride and Prejudice', authors: ['Austen, Jane'] }),
    ]);
    expect(r.map((g) => g.sources.length)).toEqual([2, 1]);
  });
});

describe('mergeResults across scripts', () => {
  it('merges a Sinhala-script record with a romanized catalogue record', () => {
    const r = mergeResults([
      base({
        provider: 'internetarchive',
        title: 'මඩොල් දූව',
        authors: ['මාර්ටින් වික්‍රමසිංහ'],
        language: 'si',
        readable: 'in-app',
      }),
      base({
        provider: 'openlibrary',
        title: 'Madol doova',
        authors: ['Martin Wickramasinghe'],
        language: 'si',
        year: '1947',
      }),
    ]);
    expect(r).toHaveLength(1);
    expect(r[0]!.primary.provider).toBe('internetarchive');
    expect(r[0]!.primary.year).toBe('1947');
  });
  it('does not merge a Sinhala original with its English translation', () => {
    const r = mergeResults([
      base({ provider: 'a', title: 'Madol doova', authors: ['Wickramasinghe'], language: 'si' }),
      base({ provider: 'b', title: 'Madol doova', authors: ['Wickramasinghe'], language: 'en' }),
    ]);
    expect(r).toHaveLength(2);
  });
});

describe('cleanAuthorName', () => {
  it('turns catalogue headings into display names', () => {
    expect(cleanAuthorName('Doyle, Arthur Conan, Sir, 1859-1930, author')).toBe('Arthur Conan Doyle');
    expect(cleanAuthorName('Austen, Jane, 1775-1817')).toBe('Jane Austen');
    expect(cleanAuthorName('Wickramasinghe, Martin')).toBe('Martin Wickramasinghe');
    expect(cleanAuthorName('Martin Wickramasinghe')).toBe('Martin Wickramasinghe');
    expect(cleanAuthorName('මාර්ටින් වික්‍රමසිංහ')).toBe('මාර්ටින් වික්‍රමසිංහ');
  });
});
