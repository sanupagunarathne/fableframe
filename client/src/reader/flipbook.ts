/**
 * Imperative wrapper around StPageFlip (page-flip 2.0.7).
 *
 * Only a sliding window of ~36 pages is in the DOM at once. When the reader
 * approaches the edge of the window, the window is rebuilt around the current
 * spread with `updateFromHtml` + `turnToPage`; because the visible spread is
 * identical before and after, the swap is invisible.
 */
import { PageFlip } from 'page-flip';
import { blockText } from '@shared/book.ts';
import type { BookLayout, PageRef } from './bookLayout.ts';
import { renderBlock } from './renderBlock.ts';

const WINDOW_BEFORE = 16;
const WINDOW_SIZE = 36;
const EDGE = 2;

export interface FlipbookOptions {
  width: number;
  height: number;
  reducedMotion: boolean;
  /** `visible` holds the pages currently on screen (two in a spread). */
  onPageChange: (ref: PageRef, visible: PageRef[]) => void;
  onFlipStart?: () => void;
}

export class Flipbook {
  private pf: PageFlip | null = null;
  private block: HTMLDivElement;
  private refs: PageRef[] = [];
  private elements: HTMLElement[] = [];
  private rebuilding = false;
  private settling = false;
  private atStart = true;
  private atEnd = true;

  constructor(
    private host: HTMLElement,
    private layout: BookLayout,
    private opts: FlipbookOptions,
  ) {
    this.block = document.createElement('div');
    this.block.className = 'ff-book';
    // StPageFlip picks portrait/landscape from the block's width, so size it explicitly.
    const landscape = host.clientWidth >= opts.width * 2;
    this.block.style.width = `${landscape ? opts.width * 2 : opts.width}px`;
    this.block.style.height = `${opts.height}px`;
    host.append(this.block);
  }

  /** Builds the page window around `target` and shows it. */
  async show(target: PageRef) {
    const { refs, index } = await this.buildWindow(target);
    if (this.layout.destroyed) return;
    // StPageFlip emits spurious 'flip' events (index 0) while it (re)loads pages;
    // ignore events until it has settled on the requested page.
    this.settling = true;
    this.refs = refs;
    this.elements = refs.map((r, i) => this.pageElement(r, i));
    if (!this.pf) {
      this.pf = new PageFlip(this.block, {
        width: this.opts.width,
        height: this.opts.height,
        size: 'fixed',
        autoSize: false,
        showCover: false,
        usePortrait: true,
        drawShadow: true,
        maxShadowOpacity: 0.45,
        flippingTime: this.opts.reducedMotion ? 1 : 750,
        mobileScrollSupport: false,
        useMouseEvents: !this.opts.reducedMotion,
        showPageCorners: true,
        disableFlipByClick: true, // clicks inside the text are for selecting, not flipping
        swipeDistance: 40,
        startPage: index,
      });
      this.pf.on('flip', () => this.onFlip());
      this.pf.on('changeState', (e) => {
        if (e.data === 'flipping') this.opts.onFlipStart?.();
      });
      this.pf.on('changeOrientation', () => this.onFlip());
      this.pf.loadFromHTML(this.elements);
    } else {
      this.pf.updateFromHtml(this.elements);
      this.pf.turnToPage(index);
    }
    this.opts.onPageChange(refs[index]!, this.visible(index));
    await new Promise((r) => setTimeout(r, 30)); // StPageFlip finishes init in a setTimeout
    this.settling = false;
  }

  private async buildWindow(target: PageRef): Promise<{ refs: PageRef[]; index: number }> {
    const L = this.layout;
    const seq: PageRef[] = [];
    const chapters = [target.chapter - 1, target.chapter, target.chapter + 1].filter(
      (c) => c >= 0 && c < L.chapterCount,
    );
    for (const c of chapters) {
      const pages = await L.ensure(c);
      pages.forEach((_, p) => seq.push({ chapter: c, page: p }));
    }
    let t = seq.findIndex((r) => r.chapter === target.chapter && r.page === target.page);
    if (t < 0) t = seq.findIndex((r) => r.chapter === target.chapter);
    let start = Math.max(0, t - WINDOW_BEFORE);
    start -= start % 2; // keep spreads aligned (every chapter has an even page count)
    const refs = seq.slice(start, start + WINDOW_SIZE);
    const first = refs[0]!;
    const last = refs.at(-1)!;
    this.atStart = first.chapter === 0 && first.page === 0;
    const lastChapterPages = L.knownPages(last.chapter)!;
    this.atEnd = last.chapter === L.chapterCount - 1 && last.page === lastChapterPages.length - 1;
    return { refs, index: t - start };
  }

  private onFlip() {
    if (!this.pf || this.settling || this.rebuilding) return;
    const index = this.pf.getCurrentPageIndex();
    const ref = this.refs[index];
    if (!ref) return;
    this.opts.onPageChange(ref, this.visible(index));
    const nearStart = index < EDGE && !this.atStart;
    const nearEnd = index >= this.refs.length - EDGE - 1 && !this.atEnd;
    if (nearStart || nearEnd) {
      this.rebuilding = true;
      this.show(ref).finally(() => (this.rebuilding = false));
    }
  }

  private pageElement(ref: PageRef, windowIndex: number): HTMLElement {
    const L = this.layout;
    const page = L.knownPages(ref.chapter)![ref.page]!;
    const chapter = L.chapters.get(ref.chapter)!;
    const el = document.createElement('div');
    const landscape = this.opts.width * 2 <= this.host.clientWidth;
    el.className = `ff-page ${landscape ? (windowIndex % 2 === 0 ? 'ff-page--left' : 'ff-page--right') : 'ff-page--single'}`;
    el.dataset.density = 'soft';
    const paper = document.createElement('div');
    paper.className = 'ff-paper';
    el.append(paper);
    if (page.blank) {
      paper.classList.add('ff-paper--blank');
      return el;
    }
    if (!page.chapterStart) {
      const run = document.createElement('div');
      run.className = 'ff-running';
      run.textContent = L.book.chapterTitles[ref.chapter] ?? L.book.title;
      paper.append(run);
    }
    const content = document.createElement('div');
    content.className = 'ff-content' + (page.chapterStart ? ' ff-chapter-start' : '');
    for (const item of page.items) {
      const block = chapter.blocks[item.block]!;
      const total = blockText(block).length;
      const node = renderBlock(block, item.from, item.to, total, L.images, L.box);
      node.dataset.block = String(item.block);
      node.dataset.from = String(item.from);
      content.append(node);
    }
    // Mouse drags inside the text select it; StPageFlip only sees drags that
    // start in the margins and corners (touch swipes still turn pages).
    content.addEventListener('mousedown', (e) => e.stopPropagation());
    paper.append(content);
    const folio = document.createElement('div');
    folio.className = 'ff-folio';
    const n = L.globalPageNumber(ref);
    folio.textContent = n ? String(n) : '';
    paper.append(folio);
    return el;
  }

  private visible(index: number): PageRef[] {
    const landscape = this.pf?.getOrientation() === 'landscape';
    return this.refs.slice(index, index + (landscape ? 2 : 1));
  }

  currentRef(): PageRef | undefined {
    return this.pf ? this.refs[this.pf.getCurrentPageIndex()] : undefined;
  }

  /** Fills in page numbers once background pagination knows them. */
  refreshFolios() {
    this.elements.forEach((el, i) => {
      const f = el.querySelector('.ff-folio');
      const n = this.layout.globalPageNumber(this.refs[i]!);
      if (f && n) f.textContent = String(n);
    });
  }

  next() {
    if (!this.pf) return;
    if (this.opts.reducedMotion) this.pf.turnToNextPage();
    else this.pf.flipNext('bottom');
    if (this.opts.reducedMotion) this.onFlip();
  }

  prev() {
    if (!this.pf) return;
    if (this.opts.reducedMotion) this.pf.turnToPrevPage();
    else this.pf.flipPrev('bottom');
    if (this.opts.reducedMotion) this.onFlip();
  }

  /**
   * Tears everything down. page-flip 2.0.7's destroy() leaves its
   * requestAnimationFrame loop and window resize listener running, so we
   * neutralize both ourselves.
   */
  destroy() {
    const pf = this.pf as unknown as {
      render?: { render: () => void };
      ui?: { onResize?: () => void };
    } | null;
    if (pf) {
      if (pf.ui?.onResize) window.removeEventListener('resize', pf.ui.onResize);
      try {
        this.pf!.destroy();
      } catch {
        /* already detached */
      }
      if (pf.render) pf.render.render = () => {};
    }
    this.pf = null;
    this.block.remove();
  }
}
