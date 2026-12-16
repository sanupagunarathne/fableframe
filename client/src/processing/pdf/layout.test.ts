import { describe, expect, it } from 'vitest';
import {
  documentMetrics,
  itemsToLines,
  linesToBlocks,
  mergeAcrossPages,
  stripRunningLines,
  type PageLines,
  type TextItem,
} from './layout.ts';

const item = (str: string, x: number, y: number, size = 10, width = str.length * size * 0.5): TextItem => ({
  str,
  x,
  y,
  size,
  width,
});

describe('itemsToLines', () => {
  it('joins items on the same baseline and inserts missing spaces', () => {
    const lines = itemsToLines([item('Hello', 50, 700), item('world', 80, 700), item('Next', 50, 686)]);
    expect(lines.map((l) => l.text)).toEqual(['Hello world', 'Next']);
  });
});

function page(n: number, lines: [string, number, number, number?][]): PageLines {
  return {
    page: n,
    width: 600,
    height: 800,
    lines: lines.map(([text, x0, y, size = 10]) => ({ text, x0, x1: x0 + 400, y, size })),
  };
}

describe('stripRunningLines', () => {
  it('removes repeated headers and page numbers', () => {
    const pages = [1, 2, 3, 4].map((n) =>
      page(n, [
        ['මඩොල් දූව', 250, 760],
        ['Body text line', 50, 600],
        [String(n), 290, 40],
      ]),
    );
    const out = stripRunningLines(pages);
    expect(out.every((p) => p.lines.length === 1 && p.lines[0]!.text === 'Body text line')).toBe(true);
  });
});

describe('linesToBlocks', () => {
  it('detects headings, paragraphs and hyphenation', () => {
    const p: PageLines = {
      page: 0,
      width: 600,
      height: 800,
      lines: [
        { text: 'Chapter One', x0: 200, x1: 400, y: 740, size: 18 },
        {
          text: 'It was a bright cold day in April, and the clocks were strik-',
          x0: 50,
          x1: 550,
          y: 700,
          size: 10,
        },
        { text: 'ing thirteen.', x0: 50, x1: 120, y: 687, size: 10 },
        {
          text: 'Winston Smith slipped quickly through the glass doors of',
          x0: 62,
          x1: 550,
          y: 674,
          size: 10,
        },
        { text: 'Victory Mansions.', x0: 50, x1: 150, y: 661, size: 10 },
      ],
    };
    const blocks = linesToBlocks(p, documentMetrics([p]));
    expect(blocks.map((b) => b.type)).toEqual(['heading', 'paragraph', 'paragraph']);
    const para = blocks[1]!;
    expect(para.type === 'paragraph' && para.inlines[0]!.t).toBe(
      'It was a bright cold day in April, and the clocks were striking thirteen.',
    );
  });
});

describe('mergeAcrossPages', () => {
  const para = (t: string, page: number) => ({ type: 'paragraph' as const, inlines: [{ t }], src: { page } });
  it('joins a sentence broken by a page break', () => {
    const out = mergeAcrossPages([
      [para('He opened the ledger and, beneath the date, wrote', 0)],
      [para('a single word.', 1), para('Next.', 1)],
    ]);
    expect(out[0]![0]).toMatchObject({
      inlines: [{ t: 'He opened the ledger and, beneath the date, wrote a single word.' }],
    });
    expect(out[1]).toHaveLength(1);
  });
  it('keeps paragraphs that end a sentence separate', () => {
    const out = mergeAcrossPages([[para('ඇය පොත විවෘත කළාය.', 0)], [para('පසුදින උදෑසන', 1)]]);
    expect(out[0]).toHaveLength(1);
    expect(out[1]).toHaveLength(1);
  });
});
