/**
 * EPUB 2/3 importer: unzips with JSZip, reads the OPF package (metadata,
 * manifest, spine) and the table of contents, and converts each spine
 * document into Fableframe chapters.
 *
 * Why not foliate-js here: foliate-js is an excellent *renderer* with its own
 * paginator, which would compete with the page-flip book. We need the content
 * as structured data for our own pagination, so a small parser is simpler.
 */
import JSZip from 'jszip';
import type { BookRecord, Chapter } from '@shared/book.ts';
import { detectLanguage, blockText } from '@shared/book.ts';
import type { AssetRow } from '../db/db.ts';
import { htmlToBlocks, parseHtml } from './htmlToBlocks.ts';

export interface ImportedBook {
  record: Omit<BookRecord, 'id' | 'addedAt' | 'hasOriginalFile'>;
  chapters: Chapter[];
  assets: AssetRow[];
}

const dirOf = (p: string) => (p.includes('/') ? p.slice(0, p.lastIndexOf('/') + 1) : '');

/** Resolves a relative href against a base path inside the zip. */
export function resolvePath(base: string, href: string): string {
  const clean = decodeURIComponent(href.split('#')[0]!.split('?')[0]!);
  const parts = (clean.startsWith('/') ? clean.slice(1) : dirOf(base) + clean).split('/');
  const out: string[] = [];
  for (const p of parts) {
    if (p === '..') out.pop();
    else if (p !== '.' && p !== '') out.push(p);
  }
  return out.join('/');
}

interface TocEntry {
  title: string;
  path: string;
  fragment?: string;
}

function readNav(doc: Document, navPath: string): TocEntry[] {
  const nav =
    [...doc.querySelectorAll('nav')].find(
      (n) =>
        (n.getAttribute('epub:type') ?? n.getAttributeNS('http://www.idpf.org/2007/ops', 'type')) === 'toc',
    ) ?? doc.querySelector('nav');
  if (!nav) return [];
  return [...nav.querySelectorAll('a[href]')].map((a) => {
    const href = a.getAttribute('href')!;
    return {
      title: (a.textContent ?? '').replace(/\s+/g, ' ').trim(),
      path: resolvePath(navPath, href),
      fragment: href.split('#')[1],
    };
  });
}

function readNcx(doc: Document, ncxPath: string): TocEntry[] {
  return [...doc.getElementsByTagName('navPoint')].map((np) => {
    const src = np.getElementsByTagName('content')[0]?.getAttribute('src') ?? '';
    const label = np.getElementsByTagName('text')[0]?.textContent ?? '';
    return {
      title: label.replace(/\s+/g, ' ').trim(),
      path: resolvePath(ncxPath, src),
      fragment: src.split('#')[1],
    };
  });
}

export async function importEpub(
  data: ArrayBuffer | Blob,
  bookId: string,
  onProgress?: (p: number, msg: string) => void,
): Promise<ImportedBook> {
  const zip = await JSZip.loadAsync(data);
  const text = async (path: string) => {
    const f = zip.file(path);
    if (!f) throw new Error(`Missing file in EPUB: ${path}`);
    return f.async('string');
  };

  const container = parseHtml(await text('META-INF/container.xml'), 'application/xml');
  const opfPath = container.getElementsByTagName('rootfile')[0]?.getAttribute('full-path');
  if (!opfPath) throw new Error('Invalid EPUB: no package document');
  const opf = parseHtml(await text(opfPath), 'application/xml');

  const dc = (name: string) =>
    [...opf.getElementsByTagNameNS('http://purl.org/dc/elements/1.1/', name)]
      .map((e) => (e.textContent ?? '').trim())
      .filter(Boolean);
  const manifest = new Map<string, { href: string; type: string; props: string }>();
  for (const item of opf.getElementsByTagName('item')) {
    manifest.set(item.getAttribute('id') ?? '', {
      href: resolvePath(opfPath, item.getAttribute('href') ?? ''),
      type: item.getAttribute('media-type') ?? '',
      props: item.getAttribute('properties') ?? '',
    });
  }
  const spine = [...opf.getElementsByTagName('itemref')]
    .filter((r) => r.getAttribute('linear') !== 'no')
    .map((r) => manifest.get(r.getAttribute('idref') ?? ''))
    .filter((m): m is NonNullable<typeof m> => !!m && /html|xml/.test(m.type));

  // Table of contents (EPUB 3 nav, else EPUB 2 NCX).
  let toc: TocEntry[] = [];
  const navItem = [...manifest.values()].find((m) => m.props.split(' ').includes('nav'));
  const ncxId = opf.getElementsByTagName('spine')[0]?.getAttribute('toc');
  const ncxItem =
    (ncxId && manifest.get(ncxId)) ||
    [...manifest.values()].find((m) => m.type === 'application/x-dtbncx+xml');
  try {
    if (navItem) toc = readNav(parseHtml(await text(navItem.href), 'application/xhtml+xml'), navItem.href);
    if (!toc.length && ncxItem)
      toc = readNcx(parseHtml(await text(ncxItem.href), 'application/xml'), ncxItem.href);
  } catch {
    /* TOC is optional */
  }

  // Images are copied into IndexedDB assets so the book works offline.
  const assets: AssetRow[] = [];
  const assetKeys = new Map<string, string>();
  const resolveImage = (docPath: string) => (src: string) => {
    if (/^(https?:|data:)/.test(src)) return null; // never fetch remote resources
    const path = resolvePath(docPath, src);
    if (!zip.file(path)) return null;
    const key = `${bookId}/${path}`;
    assetKeys.set(path, key);
    return key;
  };

  const chapters: Chapter[] = [];
  for (const [si, item] of spine.entries()) {
    onProgress?.(si / spine.length, `Reading section ${si + 1} of ${spine.length}`);
    if (navItem && item.href === navItem.href) continue;
    let doc: Document;
    try {
      doc = parseHtml(
        await text(item.href),
        item.type.includes('xhtml') ? 'application/xhtml+xml' : 'text/html',
      );
    } catch {
      continue;
    }
    const { blocks, anchors } = htmlToBlocks(doc, { resolveImage: resolveImage(item.href) });
    if (!blocks.length) continue;

    // Split one spine document into several chapters when the TOC points inside it.
    const entries = toc.filter((t) => t.path === item.href);
    const cuts = entries
      .map((e) => ({ title: e.title, at: e.fragment ? (anchors.get(e.fragment) ?? -1) : 0 }))
      .filter((c) => c.at >= 0)
      .sort((a, b) => a.at - b.at);
    if (!cuts.length || cuts[0]!.at > 0) cuts.unshift({ title: '', at: 0 });
    for (let c = 0; c < cuts.length; c++) {
      const part = blocks.slice(cuts[c]!.at, cuts[c + 1]?.at ?? blocks.length);
      if (!part.length) continue;
      const firstHeading = part.find((b) => b.type === 'heading');
      const title =
        cuts[c]!.title || (firstHeading && blockText(firstHeading)) || `Section ${chapters.length + 1}`;
      chapters.push({ title, blocks: part });
    }
  }
  if (!chapters.length) throw new Error('This EPUB contains no readable text');

  for (const [path, key] of assetKeys) {
    const blob = await zip.file(path)!.async('blob');
    const type = [...manifest.values()].find((m) => m.href === path)?.type;
    assets.push({ key, blob: type ? new Blob([blob], { type }) : blob });
  }

  // Cover image.
  let cover: string | undefined;
  const coverMetaId = [...opf.getElementsByTagName('meta')]
    .find((m) => m.getAttribute('name') === 'cover')
    ?.getAttribute('content');
  const coverItem =
    [...manifest.values()].find((m) => m.props.split(' ').includes('cover-image')) ??
    (coverMetaId ? manifest.get(coverMetaId) : undefined);
  if (coverItem && zip.file(coverItem.href)) {
    cover = `${bookId}/${coverItem.href}`;
    if (!assetKeys.has(coverItem.href))
      assets.push({
        key: cover,
        blob: new Blob([await zip.file(coverItem.href)!.async('blob')], { type: coverItem.type }),
      });
  }

  const sample = chapters
    .flatMap((c) => c.blocks.slice(0, 30))
    .map(blockText)
    .join(' ')
    .slice(0, 5000);
  const declared = dc('language')[0]?.toLowerCase();
  const detected = detectLanguage(sample);
  const language = declared?.startsWith('si')
    ? 'si'
    : declared?.startsWith('en') && detected !== 'si'
      ? 'en'
      : detected;

  onProgress?.(1, 'Done');
  return {
    record: {
      title: dc('title')[0] ?? 'Untitled',
      authors: dc('creator'),
      language,
      description: dc('description')[0]?.replace(/<[^>]+>/g, ''),
      cover,
      format: 'epub',
      chapterTitles: chapters.map((c) => c.title),
      extraction: { method: 'epub', warnings: [] },
    },
    chapters,
    assets,
  };
}
