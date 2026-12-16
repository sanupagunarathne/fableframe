/**
 * Pure functions that rebuild readable paragraphs from PDF.js text items.
 * No PDF.js or DOM dependency, so this logic is unit-tested directly.
 */
import type { Block } from '@shared/book.ts';
import { detectLanguage } from '@shared/book.ts';

/** The subset of a PDF.js TextItem we use. Coordinates are PDF user space (y grows upwards). */
export interface TextItem {
  str: string;
  x: number;
  y: number;
  width: number;
  /** Font size (from the text transform). */
  size: number;
  hasEOL?: boolean;
}

export interface Line {
  text: string;
  x0: number;
  x1: number;
  y: number;
  size: number;
}

export interface PageLines {
  page: number;
  width: number;
  height: number;
  lines: Line[];
}

const median = (xs: number[]) => {
  if (!xs.length) return 0;
  const s = [...xs].sort((a, b) => a - b);
  return s[Math.floor(s.length / 2)]!;
};

/** Groups text items into lines, keeping the PDF's content order (helps with columns). */
export function itemsToLines(items: TextItem[]): Line[] {
  const lines: Line[] = [];
  let cur: Line | null = null;
  for (const it of items) {
    if (!it.str) {
      if (it.hasEOL && cur) cur = null;
      continue;
    }
    const sameLine =
      cur && Math.abs(it.y - cur.y) < Math.max(cur.size, it.size) * 0.5 && it.x >= cur.x0 - it.size;
    if (cur && sameLine) {
      const gap = it.x - cur.x1;
      const needsSpace = gap > it.size * 0.15 && !cur.text.endsWith(' ') && !it.str.startsWith(' ');
      cur.text += (needsSpace ? ' ' : '') + it.str;
      cur.x1 = Math.max(cur.x1, it.x + it.width);
      cur.size = Math.max(cur.size, it.size);
    } else {
      cur = { text: it.str, x0: it.x, x1: it.x + it.width, y: it.y, size: it.size };
      lines.push(cur);
    }
    if (it.hasEOL) cur = null;
  }
  return (
    lines
      // U+0000 = glyph without a Unicode mapping: show it as the replacement character.
      .map((l) => ({
        ...l,
        text: l.text
          // eslint-disable-next-line no-control-regex -- U+0000 is exactly what PDF.js emits for unmapped glyphs
          .replace(/\u0000+/g, '\uFFFD')
          .replace(/\s+/g, ' ')
          .trim(),
      }))
      .filter((l) => l.text.length > 0)
  );
}

const signature = (text: string) => text.replace(/\d+/g, '#').replace(/\s+/g, ' ').trim().toLowerCase();
const isPageNumber = (text: string) => /^[-–—\s]*([0-9]{1,4}|[ivxlcdm]{1,6})[-–—\s]*$/i.test(text);

/**
 * Removes running headers/footers (lines that repeat at the top or bottom of
 * many pages) and bare page numbers.
 */
export function stripRunningLines(pages: PageLines[]): PageLines[] {
  const counts = new Map<string, number>();
  const edgeLines = (p: PageLines) => {
    const sorted = [...p.lines].sort((a, b) => b.y - a.y);
    return [...sorted.slice(0, 2), ...sorted.slice(-2)].filter(
      (l) => l.y > p.height * 0.88 || l.y < p.height * 0.12,
    );
  };
  for (const p of pages)
    for (const sig of new Set(edgeLines(p).map((l) => signature(l.text))))
      counts.set(sig, (counts.get(sig) ?? 0) + 1);
  const threshold = Math.max(3, pages.length * 0.3);
  return pages.map((p) => {
    const edges = new Set(edgeLines(p));
    return {
      ...p,
      lines: p.lines.filter(
        (l) => !(edges.has(l) && (isPageNumber(l.text) || (counts.get(signature(l.text)) ?? 0) >= threshold)),
      ),
    };
  });
}

function joinLines(a: string, b: string): string {
  // English hyphenation at line end: "exam-" + "ple" -> "example".
  if (/[A-Za-z]-$/.test(a) && /^[a-z]/.test(b)) return a.slice(0, -1) + b;
  return a + ' ' + b;
}

/** Body font size and line spacing for a whole document. */
export function documentMetrics(pages: PageLines[]): { bodySize: number; lineGap: number } {
  const sizes: number[] = [];
  const gaps: number[] = [];
  for (const p of pages) {
    p.lines.forEach((l, i) => {
      for (let k = 0; k < Math.min(l.text.length, 200); k += 20) sizes.push(l.size); // weight by length
      const prev = p.lines[i - 1];
      if (prev && Math.abs(prev.size - l.size) < 0.5) {
        const g = prev.y - l.y;
        if (g > 0 && g < l.size * 4) gaps.push(g);
      }
    });
  }
  const bodySize = median(sizes) || 10;
  return { bodySize, lineGap: median(gaps) || bodySize * 1.3 };
}

/** Turns a page's lines into heading and paragraph blocks. */
export function linesToBlocks(p: PageLines, metrics: { bodySize: number; lineGap: number }): Block[] {
  const { bodySize, lineGap } = metrics;
  const bodyLines = p.lines.filter((l) => Math.abs(l.size - bodySize) < bodySize * 0.15);
  const left = median(bodyLines.map((l) => l.x0)) || 0;
  const right = Math.max(...bodyLines.map((l) => l.x1), 0);
  const blocks: Block[] = [];
  let para: { text: string; size: number; centered: boolean } | null = null;
  let prev: Line | null = null;

  const flush = () => {
    if (!para) return;
    const text = para.text.trim();
    if (text) {
      const lang = detectLanguage(text);
      const big = para.size >= bodySize * 1.25;
      if (big && text.length < 160) {
        blocks.push({
          type: 'heading',
          level: para.size >= bodySize * 1.6 ? 1 : 2,
          text,
          src: { page: p.page },
        });
      } else {
        blocks.push({
          type: 'paragraph',
          inlines: [{ t: text }],
          lang: lang === 'und' ? undefined : lang,
          src: { page: p.page },
          ...(para.centered ? { align: 'center' as const } : {}),
        });
      }
    }
    para = null;
  };

  for (const l of p.lines) {
    const width = right - left;
    const centered =
      width > 0 && l.x0 > left + width * 0.15 && Math.abs(l.x0 - left - (right - l.x1)) < bodySize * 2;
    if (prev && para) {
      const gap = prev.y - l.y;
      const sizeChange = Math.abs(l.size - prev.size) > prev.size * 0.2;
      const bigGap = gap > lineGap * 1.45 || gap < 0;
      const indented = l.x0 > left + bodySize * 1.2 && prev.x0 <= left + bodySize * 0.5 && !centered;
      const prevShort = prev.x1 < right - bodySize * 3 && /[.!?:"'”’।]$/.test(prev.text);
      if (sizeChange || bigGap || indented || prevShort || centered !== para.centered) flush();
    }
    if (para) para.text = joinLines(para.text, l.text);
    else para = { text: l.text, size: l.size, centered };
    prev = l;
  }
  flush();
  return blocks;
}

const SENTENCE_END = /[.!?:;"'”’)\]।॥]\s*$/;

/**
 * Joins a paragraph that continues across a page break: the last paragraph of
 * a page does not end a sentence, and the next page starts with a paragraph.
 * Blocks keep the page reference of where they started.
 */
export function mergeAcrossPages(pages: Block[][]): Block[][] {
  const out = pages.map((p) => [...p]);
  for (let i = 0; i < out.length - 1; i++) {
    const last = out[i]!.at(-1);
    // Skip over empty pages (e.g. a blank page or an illustration-only page).
    let j = i + 1;
    while (j < out.length && out[j]!.length === 0) j++;
    const next = out[j]?.[0];
    if (!last || !next || last.type !== 'paragraph' || next.type !== 'paragraph' || last.align || next.align)
      continue;
    const lastText = last.inlines.map((r) => r.t).join('');
    const nextText = next.inlines.map((r) => r.t).join('');
    if (SENTENCE_END.test(lastText) || !nextText) continue;
    const joined = joinLines(lastText, nextText);
    out[i]![out[i]!.length - 1] = {
      ...last,
      inlines: [{ t: joined }],
      confidence: last.confidence ?? next.confidence,
    };
    out[j]!.shift();
  }
  return out;
}
