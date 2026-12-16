/**
 * Converts an (X)HTML document into Fableframe blocks.
 *
 * The HTML is never inserted into the page: we only read text and image
 * references from an inert DOMParser document, so scripts and event handlers in
 * imported or remote content can never run.
 */
import type { Block, Inline } from '@shared/book.ts';
import { detectLanguage } from '@shared/book.ts';

export interface HtmlConvertOptions {
  /** Resolves an <img src> to an asset key, or null to drop the image. */
  resolveImage?: (src: string) => string | null;
}

export interface HtmlConvertResult {
  blocks: Block[];
  /** element id -> index of the first block at or after that element (for TOC fragments). */
  anchors: Map<string, number>;
}

const SKIP = new Set([
  'script',
  'style',
  'noscript',
  'template',
  'head',
  'title',
  'svg:title',
  'math',
  'button',
  'input',
  'select',
  'iframe',
  'object',
]);
const SKIP_CLASS =
  /\b(mw-editsection|navbox|noprint|metadata|mw-empty-elt|toc|catlinks|printfooter|mw-references-wrap|reference|pg-boilerplate|pgheader)\b/;
const BLOCK = new Set([
  'p',
  'div',
  'section',
  'article',
  'blockquote',
  'li',
  'ul',
  'ol',
  'dl',
  'dd',
  'dt',
  'pre',
  'table',
  'tr',
  'td',
  'th',
  'figure',
  'figcaption',
  'header',
  'footer',
  'aside',
  'main',
  'body',
  'center',
  'poem',
  'tbody',
  'thead',
]);

export function htmlToBlocks(doc: Document, opts: HtmlConvertOptions = {}): HtmlConvertResult {
  const blocks: Block[] = [];
  const anchors = new Map<string, number>();
  let inlines: Inline[] = [];
  let align: 'center' | undefined;

  const flush = () => {
    const text = inlines.map((r) => r.t).join('');
    if (text.trim()) {
      // Trim leading/trailing whitespace of the paragraph while keeping runs.
      const runs = inlines.map((r) => ({ ...r }));
      runs[0]!.t = runs[0]!.t.replace(/^\s+/, '');
      runs[runs.length - 1]!.t = runs[runs.length - 1]!.t.replace(/\s+$/, '');
      const lang = detectLanguage(text);
      blocks.push({
        type: 'paragraph',
        inlines: mergeRuns(runs.filter((r) => r.t)),
        ...(lang === 'si' || lang === 'en' || lang === 'mixed' ? { lang } : {}),
        ...(align ? { align } : {}),
      });
    }
    inlines = [];
  };

  const push = (t: string, b: boolean, i: boolean) => {
    const prev = inlines.at(-1);
    // Collapse whitespace across run boundaries.
    if (prev && /\s$/.test(prev.t) && /^\s/.test(t)) t = t.replace(/^\s+/, '');
    if (!t) return;
    inlines.push({ t, ...(b ? { b: true as const } : {}), ...(i ? { i: true as const } : {}) });
  };

  const skipped = (el: Element) =>
    SKIP.has(el.localName.toLowerCase()) ||
    SKIP_CLASS.test(el.getAttribute('class') ?? '') ||
    el.getAttribute('hidden') !== null ||
    /display:\s*none/.test(el.getAttribute('style') ?? '');
  const visibleText = (node: Node): string =>
    node.nodeType === Node.TEXT_NODE
      ? (node.nodeValue ?? '')
      : node.nodeType === Node.ELEMENT_NODE && !skipped(node as Element)
        ? [...node.childNodes].map(visibleText).join('')
        : '';

  const isCentered = (el: Element) =>
    el.getAttribute('align') === 'center' ||
    /text-align:\s*center/.test(el.getAttribute('style') ?? '') ||
    /\bcenter\b/.test(el.getAttribute('class') ?? '') ||
    el.localName === 'center';

  const walk = (node: Node, b: boolean, i: boolean) => {
    if (node.nodeType === Node.TEXT_NODE) {
      const t = (node.nodeValue ?? '').replace(/[\s\u00a0]+/g, (m) => (m.includes(' ') ? ' ' : ' '));
      push(t, b, i);
      return;
    }
    if (node.nodeType !== Node.ELEMENT_NODE) return;
    const el = node as Element;
    const tag = el.localName.toLowerCase();
    if (skipped(el)) return;

    const id = el.getAttribute('id');
    const registerAnchor = () => {
      if (id && !anchors.has(id)) anchors.set(id, blocks.length + (inlines.some((r) => r.t.trim()) ? 1 : 0));
    };

    if (/^h[1-6]$/.test(tag)) {
      flush();
      registerAnchor();
      const text = visibleText(el).replace(/\s+/g, ' ').trim();
      if (text) blocks.push({ type: 'heading', level: Math.min(3, Number(tag[1])) as 1 | 2 | 3, text });
      return;
    }
    if (tag === 'img' || tag === 'image') {
      const src =
        el.getAttribute('src') ??
        el.getAttribute('href') ??
        el.getAttribute('xlink:href') ??
        el.getAttributeNS('http://www.w3.org/1999/xlink', 'href');
      const key = src && opts.resolveImage?.(src);
      if (key) {
        flush();
        blocks.push({ type: 'image', asset: key, alt: el.getAttribute('alt') ?? undefined });
      }
      return;
    }
    if (tag === 'hr') {
      flush();
      blocks.push({ type: 'break' });
      return;
    }
    if (tag === 'br') {
      push('\n', b, i);
      return;
    }

    const isBlock = BLOCK.has(tag);
    const prevAlign = align;
    if (isBlock) {
      flush();
      if (isCentered(el)) align = 'center';
    }
    registerAnchor();
    const bold = b || tag === 'b' || tag === 'strong';
    const ital = i || tag === 'i' || tag === 'em' || tag === 'cite';
    for (const child of el.childNodes) walk(child, bold, ital);
    if (isBlock) {
      flush();
      align = prevAlign;
    }
  };

  walk(doc.body ?? doc.documentElement, false, false);
  flush();
  return { blocks, anchors };
}

function mergeRuns(runs: Inline[]): Inline[] {
  const out: Inline[] = [];
  for (const r of runs) {
    const prev = out.at(-1);
    if (prev && !!prev.b === !!r.b && !!prev.i === !!r.i) prev.t += r.t;
    else out.push({ ...r });
  }
  // A line break directly at paragraph edges is meaningless.
  return out.map((r) => ({ ...r, t: r.t.replace(/ ?\n ?/g, '\n') }));
}

export function parseHtml(text: string, type: DOMParserSupportedType = 'text/html'): Document {
  const parser = new DOMParser();
  let doc = parser.parseFromString(text, type);
  if (type !== 'text/html' && doc.getElementsByTagName('parsererror').length)
    doc = parser.parseFromString(text, 'text/html');
  return doc;
}
