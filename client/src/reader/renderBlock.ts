/**
 * Turns blocks (or slices of blocks) into DOM elements. The same function is
 * used for measuring during pagination and for the visible pages, so what is
 * measured is exactly what is shown. Text is always set via textContent.
 */
import type { Block, Inline } from '@shared/book.ts';

export interface PageItem {
  block: number;
  /** Character range [from, to) of the block's text on this page. */
  from: number;
  to: number;
}

export function sliceInlines(inlines: Inline[], from: number, to: number): Inline[] {
  const out: Inline[] = [];
  let pos = 0;
  for (const r of inlines) {
    const end = pos + r.t.length;
    if (end > from && pos < to)
      out.push({ ...r, t: r.t.slice(Math.max(0, from - pos), Math.min(r.t.length, to - pos)) });
    pos = end;
    if (pos >= to) break;
  }
  return out;
}

export interface ImageInfo {
  url: string;
  width: number;
  height: number;
}

export function renderBlock(
  block: Block,
  from: number,
  to: number,
  total: number,
  images: Map<string, ImageInfo>,
  box: { width: number; height: number },
): HTMLElement {
  switch (block.type) {
    case 'heading': {
      const h = document.createElement(`h${block.level + 1}`);
      h.className = `ff-h ff-h${block.level}`;
      h.textContent = block.text;
      if (block.lang === 'si') h.lang = 'si';
      return h;
    }
    case 'paragraph': {
      const p = document.createElement('p');
      p.className = 'ff-p';
      if (from > 0) p.classList.add('ff-cont');
      if (to < total) p.classList.add('ff-split');
      if (block.align === 'center') p.classList.add('ff-center');
      if (block.confidence !== undefined && block.confidence < 70) {
        p.classList.add('ff-lowconf');
        p.title = `Uncertain OCR (${block.confidence}% confidence) — compare with the original page`;
      }
      if (block.lang === 'si') p.lang = 'si';
      else if (block.lang === 'en') p.lang = 'en';
      for (const r of sliceInlines(block.inlines, from, to)) {
        if (!r.b && !r.i) {
          p.append(r.t);
          continue;
        }
        let el: HTMLElement = document.createElement(r.b ? 'strong' : 'em');
        el.textContent = r.t;
        if (r.b && r.i) {
          const em = document.createElement('em');
          em.append(el);
          el = em;
        }
        p.append(el);
      }
      return p;
    }
    case 'image': {
      const fig = document.createElement('figure');
      fig.className = 'ff-fig';
      const info = images.get(block.asset);
      if (info) {
        const img = document.createElement('img');
        const scale = Math.min(1, box.width / info.width, (box.height * 0.92) / info.height);
        img.width = Math.max(1, Math.floor(info.width * scale));
        img.height = Math.max(1, Math.floor(info.height * scale));
        img.src = info.url;
        img.alt = block.alt ?? '';
        img.draggable = false;
        fig.append(img);
      }
      return fig;
    }
    case 'break': {
      const d = document.createElement('div');
      d.className = 'ff-break';
      d.textContent = '⁂';
      d.setAttribute('aria-hidden', 'true');
      return d;
    }
  }
}
