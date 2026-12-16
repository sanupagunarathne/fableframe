import { describe, expect, it } from 'vitest';
import { mergeResults, normalizeForMatch } from './merge.ts';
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
