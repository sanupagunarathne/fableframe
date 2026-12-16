/**
 * Adaptive pagination: lays a chapter's blocks out into fixed-size pages by
 * measuring real DOM layout in a hidden element. Paragraphs are split at word
 * boundaries (spaces), so Sinhala letter clusters are never broken.
 *
 * Pages are recomputed whenever the page size or typography changes; the
 * reading position is stored as a block/offset location, not a page number.
 */
import type { Block, Chapter, ReadingLocation } from '@shared/book.ts';
import { blockText } from '@shared/book.ts';
import { renderBlock, type ImageInfo, type PageItem } from './renderBlock.ts';

export interface Page {
  chapter: number;
  items: PageItem[];
  /** First page of a chapter (gets extra top space). */
  chapterStart: boolean;
  /** Padding page so every chapter has an even page count (spreads stay aligned). */
  blank?: boolean;
}

export interface LayoutBox {
  width: number;
  height: number;
}

/** Character positions where a paragraph may be split (after whitespace). */
function breakPoints(text: string, from: number): number[] {
  const pts: number[] = [];
  for (let i = from + 1; i < text.length; i++)
    if (/\s/.test(text[i - 1]!) && !/\s/.test(text[i]!)) pts.push(i);
  return pts;
}

export class Paginator {
  private measure: HTMLDivElement;

  constructor(
    host: HTMLElement,
    private box: LayoutBox,
    private images: Map<string, ImageInfo>,
  ) {
    this.measure = document.createElement('div');
    this.measure.className = 'ff-content ff-measure';
    this.measure.setAttribute('aria-hidden', 'true');
    host.append(this.measure);
  }

  destroy() {
    this.measure.remove();
  }

  private fits(): boolean {
    return this.measure.scrollHeight <= this.box.height + 0.5;
  }

  paginate(chapterIndex: number, chapter: Chapter): Page[] {
    const blocks = chapter.blocks;
    const pages: Page[] = [];
    const m = this.measure;
    const box = this.box;
    let items: PageItem[] = [];

    const newPage = () => {
      m.replaceChildren();
      m.classList.toggle('ff-chapter-start', pages.length === 0);
    };
    const flush = () => {
      pages.push({ chapter: chapterIndex, items, chapterStart: pages.length === 0 });
      items = [];
      newPage();
    };
    newPage();

    let bi = 0;
    let offset = 0;
    while (bi < blocks.length) {
      const block = blocks[bi]!;
      const text = blockText(block);
      const total = text.length;
      const el = renderBlock(block, offset, total, total, this.images, box);
      m.append(el);
      if (this.fits()) {
        items.push({ block: bi, from: offset, to: total });
        bi++;
        offset = 0;
        continue;
      }
      el.remove();

      if (block.type === 'paragraph') {
        // Binary search for the longest prefix that still fits on this page.
        const pts = breakPoints(text, offset);
        let lo = 0;
        let hi = pts.length - 1;
        let best = -1;
        while (lo <= hi) {
          const mid = (lo + hi) >> 1;
          const trial = renderBlock(block, offset, pts[mid]!, total, this.images, box);
          m.append(trial);
          const ok = this.fits();
          trial.remove();
          if (ok) {
            best = mid;
            lo = mid + 1;
          } else hi = mid - 1;
        }
        // Avoid a single orphan line fragment at the bottom when the page already has content.
        if (best >= 0 && !(items.length && best === 0 && pts.length > 3)) {
          m.append(renderBlock(block, offset, pts[best]!, total, this.images, box));
          items.push({ block: bi, from: offset, to: pts[best]! });
          offset = pts[best]!;
          flush();
          continue;
        }
        if (!items.length) {
          // Even one word does not fit (huge font): place it anyway.
          const to = pts[0] ?? total;
          items.push({ block: bi, from: offset, to });
          offset = to;
          if (offset >= total) {
            bi++;
            offset = 0;
          }
          flush();
          continue;
        }
      } else if (!items.length) {
        // Oversized heading/image on an empty page: place it (images are scaled to fit).
        items.push({ block: bi, from: 0, to: total });
        bi++;
        offset = 0;
        flush();
        continue;
      }

      // Keep a heading together with the text that follows it.
      const last = items.at(-1);
      if (last && items.length > 1 && blocks[last.block]!.type === 'heading' && offset === 0) {
        items.pop();
        bi = last.block;
      }
      flush();
    }
    if (items.length || pages.length === 0) flush();
    if (pages.length % 2 === 1)
      pages.push({ chapter: chapterIndex, items: [], chapterStart: false, blank: true });
    return pages;
  }
}

/** Index of the page containing a location (or the closest page before it). */
export function findPage(pages: Page[], loc: ReadingLocation): number {
  let found = 0;
  for (let i = 0; i < pages.length; i++) {
    const first = pages[i]!.items[0];
    if (!first) continue;
    if (first.block < loc.block || (first.block === loc.block && first.from <= loc.offset)) found = i;
    else break;
  }
  return found;
}

export function pageLocation(page: Page): ReadingLocation {
  const first = page.items[0];
  return { chapter: page.chapter, block: first?.block ?? 0, offset: first?.from ?? 0 };
}

/** True when a location falls on this page. */
export function pageContains(page: Page, loc: ReadingLocation): boolean {
  if (page.chapter !== loc.chapter || !page.items.length) return false;
  const first = page.items[0]!;
  const last = page.items.at(-1)!;
  const afterStart = loc.block > first.block || (loc.block === first.block && loc.offset >= first.from);
  const beforeEnd =
    loc.block < last.block || (loc.block === last.block && loc.offset < Math.max(last.to, last.from + 1));
  return afterStart && beforeEnd;
}

/** Approximate progress through the book (0..1), based on blocks. */
export function locationPercent(loc: ReadingLocation, chapterBlockCounts: number[]): number {
  const total = chapterBlockCounts.reduce((a, b) => a + b, 0) || 1;
  const before = chapterBlockCounts.slice(0, loc.chapter).reduce((a, b) => a + b, 0);
  return Math.min(1, (before + loc.block) / total);
}

export type { Block };
