import { useReadingTime } from './useReadingTime.ts';
import { useCallback, useEffect, useRef, useState } from 'react';
import { Link, useParams, useSearchParams } from 'react-router-dom';
import type { BookRecord, ReadingLocation } from '@shared/book.ts';
import { blockText } from '@shared/book.ts';
import { ModeSwitch } from '../components/ModeSwitch.tsx';
import { db, type BookmarkRow } from '../db/db.ts';
import { BookLayout, type PageRef } from './bookLayout.ts';
import { Flipbook } from './flipbook.ts';
import { OriginalPageView } from './OriginalPageView.tsx';
import { findPage, pageContains, pageLocation } from './paginate.ts';
import {
  FONT_STACKS,
  MARGIN_SIZES,
  prefersReducedMotion,
  useReaderSettings,
  type ReaderSettings,
} from './settings.ts';
import { playPageTurn } from './sound.ts';

type Panel = 'toc' | 'bookmarks' | 'search' | 'settings' | null;

/** Page size for the current window: a two-page spread on wide screens, one page on narrow ones. */
function computeDims(vw: number, vh: number) {
  const availH = vh - 64 - 72;
  const availW = vw - 96;
  const ratio = 0.68;
  let h = Math.min(availH, 920);
  let w = Math.round(h * ratio);
  if (2 * w > availW) {
    if (availW >= 760) {
      w = Math.floor(availW / 2);
      h = Math.min(availH, Math.round(w / ratio));
    } else {
      w = Math.min(availW, 560);
      h = Math.min(availH, Math.round(w / ratio));
    }
  }
  return { w: Math.max(260, w), h: Math.max(360, h) };
}

function useViewport() {
  const [vp, setVp] = useState({ w: window.innerWidth, h: window.innerHeight });
  useEffect(() => {
    let t: number;
    const on = () => {
      clearTimeout(t);
      t = window.setTimeout(() => setVp({ w: window.innerWidth, h: window.innerHeight }), 250);
    };
    window.addEventListener('resize', on);
    return () => window.removeEventListener('resize', on);
  }, []);
  return vp;
}

async function loadFonts(s: ReaderSettings) {
  const fs = `${s.fontSize}px`;
  await Promise.allSettled([
    document.fonts.load(`${fs} "Noto Serif Sinhala"`, 'අආ'),
    document.fonts.load(`600 ${fs} "Noto Serif Sinhala"`, 'අ'),
    document.fonts.load(`${fs} "EB Garamond"`, 'Aa'),
    document.fonts.load(`italic ${fs} "EB Garamond"`, 'Aa'),
    document.fonts.load(`600 ${fs} "EB Garamond"`, 'Aa'),
  ]);
  await document.fonts.ready;
}

/** Share of the book before this page: 0% on the first page, 100% on the last. */
const pagePercent = (page: number | undefined, total: number | undefined) =>
  page !== undefined && total ? Math.round(((page - 1) / Math.max(total - 1, 1)) * 100) : undefined;

export function ReaderPage() {
  const { bookId: rawId = '' } = useParams();
  // "?at=chapter.block.offset" opens a specific place (used by the Bookmarks shelf).
  const [searchParams] = useSearchParams();
  const at = searchParams.get('at');
  const bookId = decodeURIComponent(rawId);
  const settings = useReaderSettings();
  const vp = useViewport();
  const [book, setBook] = useState<BookRecord | null>(null);
  useReadingTime(book ?? undefined);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [current, setCurrent] = useState<PageRef | null>(null);
  /** Everything the chrome shows about the current page, derived when the page changes. */
  const [pageInfo, setPageInfo] = useState<{
    page?: number;
    total?: number;
    percent: number;
    originalPage?: number;
  }>({ percent: 0 });
  const [panel, setPanel] = useState<Panel>(null);
  const [idle, setIdle] = useState(false);
  const [original, setOriginal] = useState<number | null>(null);
  const [bookmarks, setBookmarks] = useState<BookmarkRow[]>([]);

  const rootRef = useRef<HTMLDivElement>(null);
  const stageRef = useRef<HTMLDivElement>(null);
  const flipRef = useRef<Flipbook | null>(null);
  const layoutRef = useRef<BookLayout | null>(null);
  const locRef = useRef<ReadingLocation>({ chapter: 0, block: 0, offset: 0 });
  const settingsRef = useRef(settings);
  useEffect(() => {
    settingsRef.current = settings;
  }, [settings]);

  // Load the book and the saved position.
  useEffect(() => {
    (async () => {
      const b = await db.books.get(bookId);
      if (!b) return setError('This book is not in your library.');
      const p = await db.progress.get(bookId);
      if (p) locRef.current = p.location;
      const jump = at?.match(/^(\d+)\.(\d+)\.(\d+)$/);
      if (jump) locRef.current = { chapter: +jump[1]!, block: +jump[2]!, offset: +jump[3]! };
      setBookmarks(await db.bookmarks.where('bookId').equals(bookId).toArray());
      await db.books.update(bookId, { lastOpenedAt: Date.now() });
      setBook(b);
    })().catch((e) => setError(String(e)));
  }, [bookId, at]);

  const pendingSave = useRef<ReadingLocation | null>(null);
  const flushProgress = useCallback(() => {
    const loc = pendingSave.current;
    if (!loc) return;
    pendingSave.current = null;
    const L = layoutRef.current;
    const percent = L ? readFraction(L, loc) : 0;
    void db.progress.put({ bookId, location: loc, percent, updatedAt: Date.now() });
  }, [bookId]);
  // Saved immediately: page turns are at most about one per second, and a
  // write that is still pending when the tab closes might never commit.
  const saveProgress = useCallback(
    (loc: ReadingLocation) => {
      pendingSave.current = loc;
      flushProgress();
    },
    [flushProgress],
  );
  // Never lose the last page when the tab is closed or the reader is left.
  useEffect(() => {
    window.addEventListener('pagehide', flushProgress);
    return () => {
      window.removeEventListener('pagehide', flushProgress);
      flushProgress();
    };
  }, [flushProgress]);

  const onPageChange = useCallback(
    (ref: PageRef, visible: PageRef[]) => {
      const L = layoutRef.current;
      if (!L) return;
      const page = L.knownPages(ref.chapter)?.[ref.page];
      if (!page) return;
      // Keep the exact saved location while it is still on screen (e.g. after a
      // relayout), so repeated resizes never drift backwards. Blank padding
      // pages also keep the previous location.
      const stillVisible = visible.some((v) => {
        const pg = L.knownPages(v.chapter)?.[v.page];
        return pg && pageContains(pg, locRef.current);
      });
      if (!page.blank && !stillVisible) {
        locRef.current = pageLocation(page);
        saveProgress(locRef.current);
      }
      const chapter = L.chapters.get(ref.chapter);
      const originalPage = page.items
        .map((i) => {
          const b = chapter?.blocks[i.block];
          return b && 'src' in b ? b.src?.page : undefined;
        })
        .find((p) => p !== undefined);
      const pageNo = L.globalPageNumber(ref);
      const total = L.totalPages();
      // Exact once every chapter is paginated; until then estimate from chapters.
      const percent = pagePercent(pageNo, total) ?? Math.round(readFraction(L, locRef.current) * 100);
      setCurrent(ref);
      setPageInfo({ page: pageNo, total, percent, originalPage });
    },
    [saveProgress],
  );

  // (Re)build layout + flipbook whenever the page size or typography changes.
  const { font, fontSize, lineHeight, margins, motion } = settings;
  useEffect(() => {
    if (!book || !stageRef.current || !rootRef.current) return;
    let cancelled = false;
    const { w, h } = computeDims(vp.w, vp.h);
    const mx = Math.round(w * MARGIN_SIZES[margins]);
    const mt = Math.round(h * 0.085);
    const mb = Math.round(h * 0.08);
    const root = rootRef.current;
    const vars: Record<string, string> = {
      '--mx': `${mx}px`,
      '--mt': `${mt}px`,
      '--mb': `${mb}px`,
      '--cw': `${w - 2 * mx}px`,
      '--ch': `${h - mt - mb}px`,
      '--fs': `${fontSize}px`,
      '--lh': String(lineHeight),
      '--reader-font': FONT_STACKS[font],
    };
    for (const [k, v] of Object.entries(vars)) root.style.setProperty(k, v);
    setLoading(true);

    (async () => {
      await loadFonts(settingsRef.current);
      if (cancelled) return;
      const layout = new BookLayout(book, stageRef.current!, { width: w - 2 * mx, height: h - mt - mb });
      const flip = new Flipbook(stageRef.current!, layout, {
        width: w,
        height: h,
        reducedMotion: prefersReducedMotion(motion),
        onPageChange,
        onFlipStart: () => settingsRef.current.pageSound && playPageTurn(),
      });
      layoutRef.current = layout;
      flipRef.current = flip;
      await flip.show(await layout.locate(locRef.current));
      if (cancelled) return;
      setLoading(false);
      layout.paginateInBackground(() => {
        flip.refreshFolios();
        setPageInfo((p) => {
          const total = layout.totalPages();
          const page = flip.currentRef() ? layout.globalPageNumber(flip.currentRef()!) : p.page;
          return { ...p, total, page, percent: pagePercent(page, total) ?? p.percent };
        });
      });
    })().catch((e) => !cancelled && setError(String(e)));

    return () => {
      cancelled = true;
      flipRef.current?.destroy();
      layoutRef.current?.destroy();
      flipRef.current = null;
      layoutRef.current = null;
    };
  }, [book, vp.w, vp.h, font, fontSize, lineHeight, margins, motion, onPageChange]);

  const jumpTo = useCallback(async (loc: ReadingLocation, highlight = false) => {
    const L = layoutRef.current;
    const F = flipRef.current;
    if (!L || !F) return;
    locRef.current = loc;
    await F.show(await L.locate(loc));
    if (highlight) {
      const el = stageRef.current?.querySelector<HTMLElement>(`.ff-content > [data-block="${loc.block}"]`);
      el?.classList.add('ff-search-hit');
    }
  }, []);

  // Keyboard navigation.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.target as HTMLElement).closest('input, textarea, select')) return;
      if (e.key === 'ArrowRight' || e.key === 'PageDown' || (e.key === ' ' && !e.shiftKey)) {
        e.preventDefault();
        flipRef.current?.next();
      } else if (e.key === 'ArrowLeft' || e.key === 'PageUp' || (e.key === ' ' && e.shiftKey)) {
        e.preventDefault();
        flipRef.current?.prev();
      } else if (e.key === 'Escape') {
        setPanel(null);
        setOriginal(null);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  // Distraction-free reading: hide controls after a few seconds without movement.
  useEffect(() => {
    let t: number;
    const wake = () => {
      setIdle(false);
      clearTimeout(t);
      t = window.setTimeout(() => setIdle(true), 3000);
    };
    wake();
    window.addEventListener('mousemove', wake);
    window.addEventListener('keydown', wake);
    window.addEventListener('touchstart', wake);
    return () => {
      clearTimeout(t);
      window.removeEventListener('mousemove', wake);
      window.removeEventListener('keydown', wake);
      window.removeEventListener('touchstart', wake);
    };
  }, []);

  if (error)
    return (
      <div className="library-env grid h-full place-items-center p-6 text-center">
        <div>
          <p className="mb-4">{error}</p>
          <Link className="underline" to="/library">
            Back to the library
          </Link>
        </div>
      </div>
    );

  const { percent, originalPage: originalPageIndex } = pageInfo;

  return (
    <div
      ref={rootRef}
      className="ff-reader"
      data-theme={settings.theme}
      data-env={settings.environment}
      data-align={settings.justify ? 'justify' : 'start'}
      data-idle={idle && !panel ? 'true' : 'false'}
    >
      <header className="ff-chrome ff-top absolute inset-x-0 top-0 z-10 flex h-16 items-center gap-2 bg-gradient-to-b from-black/45 to-transparent px-4 text-amber-50">
        <Link to="/library" className="ff-btn" aria-label="Back to library">
          ← Library
        </Link>
        <div
          className="mx-2 min-w-0 flex-1 truncate text-center font-display text-lg"
          lang={book?.language === 'si' ? 'si' : undefined}
        >
          {book?.title}
          {book?.authors[0] && <span className="ml-2 text-sm opacity-70">· {book.authors[0]}</span>}
        </div>
        <button
          className="ff-btn"
          onClick={() => setPanel(panel === 'toc' ? null : 'toc')}
          aria-pressed={panel === 'toc'}
        >
          Contents
        </button>
        <button
          className="ff-btn"
          onClick={() => setPanel(panel === 'search' ? null : 'search')}
          aria-pressed={panel === 'search'}
        >
          Search
        </button>
        <button
          className="ff-btn"
          onClick={() => setPanel(panel === 'bookmarks' ? null : 'bookmarks')}
          aria-pressed={panel === 'bookmarks'}
        >
          Bookmarks
        </button>
        {book?.hasOriginalFile && book.originalPageCount && (
          <button className="ff-btn" onClick={() => setOriginal(originalPageIndex ?? 0)}>
            Original page
          </button>
        )}
        <button
          className="ff-btn"
          onClick={() => setPanel(panel === 'settings' ? null : 'settings')}
          aria-pressed={panel === 'settings'}
          aria-label="Reading settings"
        >
          Aa
        </button>
        {/* Not offered where the browser has no full-screen mode (e.g. Safari on iPhone). */}
        {document.fullscreenEnabled && (
          <button
            className="ff-btn"
            aria-label="Full screen"
            onClick={() =>
              void (
                document.fullscreenElement
                  ? document.exitFullscreen()
                  : document.documentElement.requestFullscreen()
              ).catch(() => {})
            }
          >
            ⛶
          </button>
        )}
      </header>

      <div ref={stageRef} className="ff-stage" />
      {loading && (
        <div className="absolute inset-0 grid place-items-center text-amber-50/80">
          <p className="font-display text-lg">Opening the book…</p>
        </div>
      )}

      <button
        className="ff-chrome absolute top-1/2 left-2 z-10 -translate-y-1/2 rounded-full p-3 text-3xl text-amber-50/70 hover:text-amber-50"
        aria-label="Previous page"
        onClick={() => flipRef.current?.prev()}
      >
        ‹
      </button>
      <button
        className="ff-chrome absolute top-1/2 right-2 z-10 -translate-y-1/2 rounded-full p-3 text-3xl text-amber-50/70 hover:text-amber-50"
        aria-label="Next page"
        onClick={() => flipRef.current?.next()}
      >
        ›
      </button>

      <footer className="ff-chrome absolute inset-x-0 bottom-0 z-10 flex h-[72px] flex-col items-center justify-center gap-1.5 bg-gradient-to-t from-black/45 to-transparent px-40 text-xs text-amber-50/85">
        <div className="truncate" lang={book?.language === 'si' ? 'si' : undefined}>
          {current && book?.chapterTitles[current.chapter]}
          {pageInfo.page
            ? ` · page ${pageInfo.page}${pageInfo.total ? ` of ${pageInfo.total}` : ''}`
            : ''} · {percent}%
        </div>
        <div className="h-1 w-full max-w-md overflow-hidden rounded bg-white/20">
          <div className="h-full bg-amber-200/80 transition-[width]" style={{ width: `${percent}%` }} />
        </div>
      </footer>

      {panel === 'toc' && book && (
        <aside className="ff-panel" aria-label="Table of contents">
          <h2 className="mb-3 font-display text-xl">Contents</h2>
          <ol className="grid gap-0.5 text-sm">
            {book.chapterTitles.map((t, i) => (
              <li key={i}>
                <button
                  className={`w-full rounded px-2 py-1.5 text-left hover:bg-black/5 ${current?.chapter === i ? 'font-semibold' : ''}`}
                  onClick={() => {
                    jumpTo({ chapter: i, block: 0, offset: 0 });
                    setPanel(null);
                  }}
                >
                  {t}
                </button>
              </li>
            ))}
          </ol>
          {book.origin && (
            <p className="mt-6 border-t border-current/10 pt-3 text-xs opacity-70">
              Source: {book.origin.attribution}
              {book.origin.license ? ` · ${book.origin.license}` : ''}
              {book.origin.url && (
                <>
                  {' · '}
                  <a className="underline" href={book.origin.url} target="_blank" rel="noreferrer noopener">
                    original
                  </a>
                </>
              )}
            </p>
          )}
          {book.extraction?.warnings.length ? (
            <p className="mt-3 text-xs opacity-70">{book.extraction.warnings.join(' ')}</p>
          ) : null}
        </aside>
      )}

      {panel === 'bookmarks' && book && (
        <aside className="ff-panel" aria-label="Bookmarks">
          <h2 className="mb-3 font-display text-xl">Bookmarks</h2>
          <button
            className="mb-4 w-full rounded-full bg-[#3a2414] px-4 py-2 text-sm text-amber-50"
            onClick={async () => {
              const loc = locRef.current;
              const ch = layoutRef.current?.chapters.get(loc.chapter);
              const snippet = ch
                ? blockText(ch.blocks[loc.block] ?? { type: 'break' }).slice(loc.offset, loc.offset + 80)
                : '';
              const label = `${book.chapterTitles[loc.chapter] ?? ''} — ${snippet}`.trim();
              await db.bookmarks.add({ bookId, location: loc, label, createdAt: Date.now() });
              setBookmarks(await db.bookmarks.where('bookId').equals(bookId).toArray());
            }}
          >
            Bookmark this page
          </button>
          {!bookmarks.length && <p className="text-sm opacity-70">No bookmarks yet.</p>}
          <ul className="grid gap-2 text-sm">
            {bookmarks.map((b) => (
              <li key={b.id} className="flex items-start gap-2 rounded-lg bg-black/5 p-2">
                <button
                  className="flex-1 text-left"
                  onClick={() => {
                    jumpTo(b.location);
                    setPanel(null);
                  }}
                >
                  {b.label}
                </button>
                <button
                  aria-label="Delete bookmark"
                  className="opacity-60 hover:opacity-100"
                  onClick={async () => {
                    await db.bookmarks.delete(b.id!);
                    setBookmarks(await db.bookmarks.where('bookId').equals(bookId).toArray());
                  }}
                >
                  ✕
                </button>
              </li>
            ))}
          </ul>
        </aside>
      )}

      {panel === 'search' && book && (
        <SearchPanel
          book={book}
          onJump={(loc) => {
            jumpTo(loc, true);
            setPanel(null);
          }}
        />
      )}
      {panel === 'settings' && <SettingsPanel />}
      {original !== null && book?.originalPageCount && (
        <OriginalPageView
          bookId={bookId}
          page={original}
          pageCount={book.originalPageCount}
          onClose={() => setOriginal(null)}
        />
      )}
      <ModeSwitch mode="library" className="ff-chrome" />
    </div>
  );
}

function SearchPanel({ book, onJump }: { book: BookRecord; onJump: (loc: ReadingLocation) => void }) {
  const [q, setQ] = useState('');
  const [hits, setHits] = useState<
    { loc: ReadingLocation; before: string; match: string; after: string; chapter: string }[] | null
  >(null);
  async function run() {
    const needle = q.trim().normalize('NFC').toLowerCase();
    if (!needle) return;
    const out: NonNullable<typeof hits> = [];
    const rows = await db.chapters.where('bookId').equals(book.id).toArray();
    rows.sort((a, b) => a.index - b.index);
    outer: for (const row of rows) {
      for (const [bi, block] of row.chapter.blocks.entries()) {
        const text = blockText(block);
        const lower = text.normalize('NFC').toLowerCase();
        let at = lower.indexOf(needle);
        while (at >= 0) {
          out.push({
            loc: { chapter: row.index, block: bi, offset: at },
            before: text.slice(Math.max(0, at - 40), at),
            match: text.slice(at, at + needle.length),
            after: text.slice(at + needle.length, at + needle.length + 60),
            chapter: row.chapter.title,
          });
          if (out.length >= 200) break outer;
          at = lower.indexOf(needle, at + needle.length);
        }
      }
    }
    setHits(out);
  }
  return (
    <aside className="ff-panel" aria-label="Search in book">
      <h2 className="mb-3 font-display text-xl">Search in this book</h2>
      <form
        onSubmit={(e) => {
          e.preventDefault();
          run();
        }}
        className="flex gap-2"
      >
        <input
          autoFocus
          value={q}
          onChange={(e) => setQ(e.target.value)}
          className="min-w-0 flex-1 rounded-full border border-current/20 bg-white/60 px-4 py-2 text-sm text-black"
          placeholder="Search in this book…"
        />
        <button className="rounded-full bg-[#3a2414] px-4 text-sm text-amber-50">Find</button>
      </form>
      {hits && (
        <p className="mt-3 text-xs opacity-70">
          {hits.length}
          {hits.length >= 200 ? '+' : ''} matches
        </p>
      )}
      <ul className="mt-2 grid gap-1 text-sm">
        {hits?.map((h, i) => (
          <li key={i}>
            <button className="w-full rounded p-2 text-left hover:bg-black/5" onClick={() => onJump(h.loc)}>
              <div className="text-[11px] opacity-60">{h.chapter}</div>
              <span className="opacity-75">…{h.before}</span>
              <mark className="bg-amber-300/70 px-0.5">{h.match}</mark>
              <span className="opacity-75">{h.after}…</span>
            </button>
          </li>
        ))}
      </ul>
    </aside>
  );
}

const Row = ({ label, children }: { label: string; children: React.ReactNode }) => (
  <div className="mb-4">
    <div className="mb-1.5 text-xs font-semibold tracking-wider uppercase opacity-70">{label}</div>
    <div className="flex flex-wrap gap-1.5">{children}</div>
  </div>
);
const Opt = <T extends string | number | boolean>({
  value,
  current,
  onPick,
  children,
}: {
  value: T;
  current: T;
  onPick: (v: T) => void;
  children: React.ReactNode;
}) => (
  <button
    aria-pressed={value === current}
    onClick={() => onPick(value)}
    className={`rounded-full border px-3 py-1 text-sm ${value === current ? 'border-transparent bg-[#3a2414] text-amber-50' : 'border-current/20 hover:bg-black/5'}`}
  >
    {children}
  </button>
);

function SettingsPanel() {
  const s = useReaderSettings();
  return (
    <aside className="ff-panel" aria-label="Reading settings">
      <h2 className="mb-4 font-display text-xl">Reading settings</h2>
      <Row label="Page">
        <Opt value="vintage" current={s.theme} onPick={(theme) => s.set({ theme })}>
          Vintage
        </Opt>
        <Opt value="modern" current={s.theme} onPick={(theme) => s.set({ theme })}>
          Modern
        </Opt>
        <Opt value="night" current={s.theme} onPick={(theme) => s.set({ theme })}>
          Night
        </Opt>
      </Row>
      <Row label="Surroundings">
        <Opt value="desk" current={s.environment} onPick={(environment) => s.set({ environment })}>
          Wooden desk
        </Opt>
        <Opt value="library" current={s.environment} onPick={(environment) => s.set({ environment })}>
          Vintage library
        </Opt>
        <Opt value="midnight" current={s.environment} onPick={(environment) => s.set({ environment })}>
          Midnight study
        </Opt>
        <Opt value="plain" current={s.environment} onPick={(environment) => s.set({ environment })}>
          Plain
        </Opt>
      </Row>
      <Row label="Typeface">
        <Opt value="garamond" current={s.font} onPick={(font) => s.set({ font })}>
          EB Garamond
        </Opt>
        <Opt value="georgia" current={s.font} onPick={(font) => s.set({ font })}>
          Georgia
        </Opt>
        <Opt value="noto" current={s.font} onPick={(font) => s.set({ font })}>
          Noto Serif
        </Opt>
      </Row>
      <Row label={`Text size · ${s.fontSize}px`}>
        <input
          type="range"
          min={14}
          max={30}
          value={s.fontSize}
          onChange={(e) => s.set({ fontSize: Number(e.target.value) })}
          className="w-full"
          aria-label="Text size"
        />
      </Row>
      <Row label={`Line spacing · ${s.lineHeight.toFixed(2)}`}>
        <input
          type="range"
          min={1.3}
          max={2.2}
          step={0.05}
          value={s.lineHeight}
          onChange={(e) => s.set({ lineHeight: Number(e.target.value) })}
          className="w-full"
          aria-label="Line spacing"
        />
      </Row>
      <Row label="Margins">
        <Opt value="narrow" current={s.margins} onPick={(margins) => s.set({ margins })}>
          Narrow
        </Opt>
        <Opt value="normal" current={s.margins} onPick={(margins) => s.set({ margins })}>
          Normal
        </Opt>
        <Opt value="wide" current={s.margins} onPick={(margins) => s.set({ margins })}>
          Wide
        </Opt>
      </Row>
      <Row label="Alignment">
        <Opt value={true} current={s.justify} onPick={(justify) => s.set({ justify })}>
          Justified
        </Opt>
        <Opt value={false} current={s.justify} onPick={(justify) => s.set({ justify })}>
          Left
        </Opt>
      </Row>
      <Row label="Page turning">
        <Opt value="system" current={s.motion} onPick={(motion) => s.set({ motion })}>
          Follow system
        </Opt>
        <Opt value="full" current={s.motion} onPick={(motion) => s.set({ motion })}>
          Animated
        </Opt>
        <Opt value="reduced" current={s.motion} onPick={(motion) => s.set({ motion })}>
          Reduced motion
        </Opt>
      </Row>
      <Row label="Sound">
        <Opt value={false} current={s.pageSound} onPick={(pageSound) => s.set({ pageSound })}>
          Off
        </Opt>
        <Opt value={true} current={s.pageSound} onPick={(pageSound) => s.set({ pageSound })}>
          Page-turn sound
        </Opt>
      </Row>
    </aside>
  );
}

/**
 * Share of the book read at a location: by pages when all chapters are
 * paginated, otherwise estimated from the chapter and block position.
 */
function readFraction(L: BookLayout, loc: ReadingLocation): number {
  const pages = L.knownPages(loc.chapter);
  if (pages) {
    const page = L.globalPageNumber({ chapter: loc.chapter, page: findPage(pages, loc) });
    const total = L.totalPages();
    if (page !== undefined && total) return Math.min(1, page / total);
  }
  const blocks = L.chapters.get(loc.chapter)?.blocks.length || 1;
  return Math.min(1, (loc.chapter + loc.block / blocks) / L.chapterCount);
}
