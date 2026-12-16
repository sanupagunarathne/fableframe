import { describe, expect, it } from 'vitest';
import { findPage, pageContains, type Page } from './paginate.ts';

const page = (items: [number, number, number][]): Page => ({
  chapter: 0,
  chapterStart: false,
  items: items.map(([block, from, to]) => ({ block, from, to })),
});
const pages = [
  page([
    [0, 0, 10],
    [1, 0, 40],
  ]),
  page([[1, 40, 120]]),
  page([
    [1, 120, 130],
    [2, 0, 5],
  ]),
];

describe('location mapping', () => {
  it('finds the page holding a location, independent of page size', () => {
    expect(findPage(pages, { chapter: 0, block: 1, offset: 39 })).toBe(0);
    expect(findPage(pages, { chapter: 0, block: 1, offset: 40 })).toBe(1);
    expect(findPage(pages, { chapter: 0, block: 2, offset: 3 })).toBe(2);
  });
  it('pageContains respects block/offset ranges', () => {
    expect(pageContains(pages[1]!, { chapter: 0, block: 1, offset: 80 })).toBe(true);
    expect(pageContains(pages[1]!, { chapter: 0, block: 1, offset: 120 })).toBe(false);
    expect(pageContains(pages[2]!, { chapter: 0, block: 2, offset: 0 })).toBe(true);
  });
});
