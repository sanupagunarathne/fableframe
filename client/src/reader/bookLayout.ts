/**
 * Holds the paginated layout of one book for one page size + typography.
 * Chapters are loaded from IndexedDB and paginated on demand, so a long book
 * never needs to be laid out (or rendered) all at once.
 */
import type { BookRecord, Chapter, ReadingLocation } from '@shared/book.ts';
import { db, loadChapter } from '../db/db.ts';
import { Paginator, findPage, type LayoutBox, type Page } from './paginate.ts';
import type { ImageInfo } from './renderBlock.ts';

export interface PageRef {
  chapter: number;
  page: number;
}

export class BookLayout {
  readonly chapters = new Map<number, Chapter>();
  private pages = new Map<number, Page[]>();
  private pending = new Map<number, Promise<Page[]>>();
  private paginator: Paginator;
  private objectUrls: string[] = [];
  readonly images = new Map<string, ImageInfo>();
  destroyed = false;

  constructor(
    readonly book: BookRecord,
    host: HTMLElement,
    readonly box: LayoutBox,
  ) {
    this.paginator = new Paginator(host, box, this.images);
  }

  get chapterCount() {
    return this.book.chapterTitles.length;
  }

  destroy() {
    this.destroyed = true;
    this.paginator.destroy();
    this.objectUrls.forEach((u) => URL.revokeObjectURL(u));
  }

  async chapter(i: number): Promise<Chapter> {
    let c = this.chapters.get(i);
    if (!c) {
      c = await loadChapter(this.book.id, i);
      this.chapters.set(i, c);
    }
    return c;
  }

  /** Loads image assets used by a chapter and records their natural sizes. */
  private async loadImages(chapter: Chapter) {
    for (const b of chapter.blocks) {
      if (b.type !== 'image' || this.images.has(b.asset)) continue;
      const row = await db.assets.get(b.asset);
      if (!row) continue;
      const url = URL.createObjectURL(row.blob);
      this.objectUrls.push(url);
      const img = new Image();
      img.src = url;
      try {
        await img.decode();
        this.images.set(b.asset, { url, width: img.naturalWidth, height: img.naturalHeight });
      } catch {
        /* undecodable image: skipped */
      }
    }
  }

  knownPages(i: number): Page[] | undefined {
    return this.pages.get(i);
  }

  ensure(i: number): Promise<Page[]> {
    const done = this.pages.get(i);
    if (done) return Promise.resolve(done);
    let p = this.pending.get(i);
    if (!p) {
      p = (async () => {
        const ch = await this.chapter(i);
        await this.loadImages(ch);
        if (this.destroyed) return [];
        const pages = this.paginator.paginate(i, ch);
        this.pages.set(i, pages);
        this.pending.delete(i);
        return pages;
      })();
      this.pending.set(i, p);
    }
    return p;
  }

  async locate(loc: ReadingLocation): Promise<PageRef> {
    const chapter = Math.max(0, Math.min(this.chapterCount - 1, loc.chapter));
    const pages = await this.ensure(chapter);
    return { chapter, page: findPage(pages, { ...loc, chapter }) };
  }

  /** Book-wide page number (1-based), known once all earlier chapters are paginated. */
  globalPageNumber(ref: PageRef): number | undefined {
    let n = 0;
    for (let c = 0; c < ref.chapter; c++) {
      const pages = this.pages.get(c);
      if (!pages) return undefined;
      n += pages.length;
    }
    return n + ref.page + 1;
  }

  totalPages(): number | undefined {
    let n = 0;
    for (let c = 0; c < this.chapterCount; c++) {
      const pages = this.pages.get(c);
      if (!pages) return undefined;
      n += pages.length;
    }
    return n;
  }

  /** Paginates the remaining chapters in idle time (for page numbers and totals). */
  async paginateInBackground(onProgress?: () => void) {
    for (let c = 0; c < this.chapterCount && !this.destroyed; c++) {
      if (this.pages.has(c)) continue;
      await new Promise((r) => (window.requestIdleCallback ?? setTimeout)(r));
      if (this.destroyed) return;
      await this.ensure(c);
      onProgress?.();
    }
  }
}
