import { useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import type { BookRecord } from '@shared/book.ts';
import type { BookDetails, MergedBook } from '@shared/providers.ts';
import { bookDetails } from '../api.ts';
import { deleteBook, type ListId } from '../db/db.ts';
import { Heart } from './BookCard.tsx';
import { Cover } from './Cover.tsx';
import {
  entryFromBook,
  entryFromRemote,
  isFinished,
  readPath,
  readSource,
  remoteKey,
  setInList,
  useLibraryData,
  type LibraryData,
  type ListEntry,
} from './data.ts';
import {
  isPersonName,
  langLabel,
  readableAttribution,
  readableLabel,
  sourceName,
  type DetailTarget,
} from './ui.ts';

/** Side panel with a book's details, its sources and personal-list actions. */
export function BookDetail({ target, onClose }: { target: DetailTarget; onClose: () => void }) {
  const data = useLibraryData();
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && onClose();
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

  const local =
    target.kind === 'local'
      ? data?.booksById.get(target.bookId)
      : data?.booksById.get(remoteKey(target.book));

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Book details"
      className="fixed inset-0 z-40 flex justify-end bg-black/30"
      onClick={(e) => e.target === e.currentTarget && onClose()}
    >
      <aside className="h-full w-full max-w-md overflow-x-hidden overflow-y-auto bg-[#f7efdd] p-6 [overflow-wrap:anywhere] shadow-2xl">
        <button onClick={onClose} className="float-right text-2xl leading-none" aria-label="Close">
          ×
        </button>
        {!data ? null : target.kind === 'remote' ? (
          <RemoteDetail book={target.book} local={local} data={data} onClose={onClose} />
        ) : local ? (
          <LocalDetail book={local} data={data} onClose={onClose} />
        ) : (
          <p className="mt-8">This book is no longer on this computer.</p>
        )}
      </aside>
    </div>
  );
}

function Header({
  cover,
  title,
  authors,
  language,
  onClose,
}: {
  cover?: string;
  title: string;
  authors: string[];
  language: string;
  onClose: () => void;
}) {
  return (
    <>
      <div className="w-36">
        <Cover cover={cover} title={title} author={authors[0]} />
      </div>
      <h2 className="mt-4 font-display text-2xl leading-tight" lang={language === 'si' ? 'si' : undefined}>
        {title}
      </h2>
      <p className="mt-1 text-sm text-[#5b3a21]">
        {authors.length
          ? authors.map((a, i) => (
              <span key={a}>
                {i > 0 && ', '}
                {!isPersonName(a) ? (
                  a
                ) : (
                  <Link
                    to={`/library/search?${new URLSearchParams({ q: a, lang: language === 'en' ? 'en' : 'all', by: 'author' })}`}
                    onClick={onClose}
                    className="underline decoration-[#5b3a21]/30 underline-offset-2 hover:decoration-[#5b3a21]"
                    title={`More by ${a}`}
                  >
                    {a}
                  </Link>
                )}
              </span>
            ))
          : 'Unknown author'}
      </p>
    </>
  );
}

const LISTS: { id: Exclude<ListId, 'wattpad'>; si: string; en: string }[] = [
  { id: 'want', si: 'කියවීමට', en: 'Want to read' },
  { id: 'finished', si: 'කියවා අවසන්', en: 'Finished' },
];

function ListButtons({ entry, data }: { entry: ListEntry; data: LibraryData }) {
  const lists = data.lists.get(entry.key);
  const fav = lists?.has('favorite') ?? false;
  return (
    <div className="mt-4 flex flex-wrap gap-2 text-sm">
      <button
        onClick={() => setInList('favorite', entry, !fav)}
        aria-pressed={fav}
        className={`flex items-center gap-1.5 rounded-full border px-3 py-1.5 ${fav ? 'border-[#e0564a]/40 bg-[#e0564a]/10' : 'border-[#5b3a21]/25 hover:bg-[#5b3a21]/10'}`}
      >
        <Heart filled={fav} /> {fav ? 'Favorite' : 'Add to favorites'}
      </button>
      {LISTS.map((l) => {
        const on = lists?.has(l.id) ?? false;
        return (
          <button
            key={l.id}
            onClick={() => setInList(l.id, entry, !on)}
            aria-pressed={on}
            className={`rounded-full border px-3 py-1.5 ${on ? 'border-[#3a2414] bg-[#3a2414] text-amber-50' : 'border-[#5b3a21]/25 hover:bg-[#5b3a21]/10'}`}
          >
            {on ? '✓ ' : ''}
            <span lang="si">{l.si}</span> · {l.en}
          </button>
        );
      })}
    </div>
  );
}

function Facts({ rows }: { rows: [string, React.ReactNode | undefined][] }) {
  const shown = rows.filter(([, v]) => v !== undefined && v !== '' && v !== null);
  if (!shown.length) return null;
  return (
    <dl className="mt-4 grid grid-cols-[auto_1fr] gap-x-3 gap-y-1 text-sm">
      {shown.map(([k, v]) => (
        <div key={k} className="contents">
          <dt className="opacity-70">{k}</dt>
          <dd className="min-w-0 [overflow-wrap:anywhere]">{v}</dd>
        </div>
      ))}
    </dl>
  );
}

function RemoteDetail({
  book,
  local,
  data,
  onClose,
}: {
  book: MergedBook;
  local?: BookRecord;
  data: LibraryData;
  onClose: () => void;
}) {
  const navigate = useNavigate();
  const [state, setState] = useState<{ busy: boolean; msg?: string; error?: string }>({ busy: false });
  const [details, setDetails] = useState<BookDetails | null>(null);
  const p = book.primary;
  const source = readSource(book);
  const readable = source.readable === 'in-app';

  // Fetch extra metadata from every source and combine it (first value wins).
  useEffect(() => {
    let alive = true;
    Promise.allSettled(book.sources.map((s) => bookDetails(s.provider, s.providerItemId))).then((all) => {
      if (!alive) return;
      const merged: BookDetails = {};
      for (const r of all) {
        if (r.status !== 'fulfilled') continue; // details are optional; the search result is enough
        for (const [k, v] of Object.entries(r.value) as [keyof BookDetails, never][]) {
          const empty = v === undefined || (Array.isArray(v) && !(v as unknown[]).length);
          if (!empty && merged[k] === undefined) merged[k] = v;
        }
      }
      setDetails(merged);
    });
    return () => {
      alive = false;
    };
  }, [book]);

  async function read() {
    if (local) return navigate(readPath(local.id));
    setState({ busy: true, msg: 'Retrieving…' });
    try {
      const { retrieveRemoteBook } = await import('../processing/importer.ts');
      const record = await retrieveRemoteBook(source, (_p, msg) => setState({ busy: true, msg }));
      navigate(readPath(record.id));
    } catch (err) {
      setState({ busy: false, error: (err as Error).message });
    }
  }

  const description = details?.description ?? p.description;
  const isbns = details?.isbns?.length ? details.isbns : p.isbns;
  const subjects = details?.subjects?.length ? details.subjects : p.subjects;

  return (
    <>
      <Header
        cover={p.coverUrl}
        title={p.title}
        authors={p.authors}
        language={p.language}
        onClose={onClose}
      />
      <ListButtons entry={entryFromRemote(book)} data={data} />

      <div className="mt-5 grid gap-2">
        {local || readable ? (
          <button
            disabled={state.busy}
            onClick={read}
            className="rounded-full bg-[#3a2414] px-5 py-2.5 text-amber-50 hover:bg-[#5b3a21] disabled:opacity-60"
          >
            {state.busy
              ? state.msg
              : local
                ? data.progress.has(local.id)
                  ? 'Continue reading · දිගටම කියවන්න'
                  : 'Open in the reader'
                : 'Open in the reader · කියවන්න'}
          </button>
        ) : (
          <p className="rounded-lg bg-[#5b3a21]/10 p-3 text-sm">
            No copy that Fableframe can retrieve was found.
            {book.sources.some((s) => s.externalUrl) &&
              ' You can read or borrow it on the source site below.'}{' '}
            You can still keep it in your lists, or import your own copy.
          </p>
        )}
        {state.error && <p className="rounded-lg bg-red-100 p-3 text-sm text-red-900">{state.error}</p>}
        {readable && !local && (
          <p className="text-xs text-[#5b3a21]/70">
            The book is downloaded once from {sourceName(source.provider)} and kept on this computer.
          </p>
        )}
      </div>

      <Facts
        rows={[
          ['Original title', details?.originalTitle],
          ['Translator', details?.translators?.join(', ') || undefined],
          ['Publisher', details?.publishers?.join('; ') || undefined],
          ['Published', details?.publishDate ?? p.year],
          ['Pages', details?.pages],
          ['Chapters', details?.chapters],
          ['Editions', details?.editionCount],
          ['ISBN', isbns?.join(', ')],
          ['Language', langLabel(p.language)],
          ['Formats', details?.formats?.join(', ') || undefined],
          ['Access', details?.access],
        ]}
      />
      {details === null && <p className="mt-3 animate-pulse text-xs opacity-60">Loading more details…</p>}
      {description && <p className="mt-4 text-sm leading-relaxed whitespace-pre-line">{description}</p>}
      {subjects?.length ? <p className="mt-3 text-xs opacity-70">{subjects.join(' · ')}</p> : null}

      <h3 className="mt-6 mb-2 text-sm font-semibold">Sources · මූලාශ්‍ර</h3>
      <ul className="grid gap-2 text-sm">
        {book.sources.map((s) => (
          <li key={s.provider + s.providerItemId} className="rounded-lg bg-white/50 p-3">
            <div className="font-medium">{sourceName(s.provider)}</div>
            {s.attribution && s.attribution !== sourceName(s.provider) && (
              <div className="text-xs [overflow-wrap:anywhere] opacity-75">
                {readableAttribution(s.attribution)}
              </div>
            )}
            <div className="text-xs opacity-75">
              {readableLabel[s.readable]}
              {s.license ? ` · ${s.license}` : ''}
            </div>
            {s.externalUrl && (
              <a
                href={s.externalUrl}
                target="_blank"
                rel="noreferrer noopener"
                className="text-xs text-[#8a5a2e] underline"
              >
                Open original page ↗
              </a>
            )}
          </li>
        ))}
      </ul>
    </>
  );
}

function LocalDetail({ book, data, onClose }: { book: BookRecord; data: LibraryData; onClose: () => void }) {
  const navigate = useNavigate();
  const progress = data.progress.get(book.id);
  const marks = data.bookmarkCounts.get(book.id) ?? 0;
  const ex = book.extraction;
  const origin = book.origin;
  return (
    <>
      <Header
        cover={book.cover}
        title={book.title}
        authors={book.authors}
        language={book.language}
        onClose={onClose}
      />
      <ListButtons entry={entryFromBook(book)} data={data} />
      <button
        onClick={() => navigate(readPath(book.id))}
        className="mt-5 w-full rounded-full bg-[#3a2414] px-5 py-2.5 text-amber-50 hover:bg-[#5b3a21]"
      >
        {progress ? 'Continue reading · දිගටම කියවන්න' : 'Start reading · කියවන්න'}
      </button>
      <Facts
        rows={[
          ['Progress', progress ? `${Math.round(progress.percent * 100)}%` : 'Not started'],
          ['Status', isFinished(data, book.id) ? 'Finished · කියවා අවසන්' : undefined],
          ['Bookmarks', marks || undefined],
          ['Original title', book.originalTitle],
          ['Translator', book.translators?.join(', ') || undefined],
          ['Language', langLabel(book.language)],
          ['Format', FORMAT_LABELS[book.format]],
          ['Chapters', book.chapterTitles.length],
          ['Original pages', book.originalPageCount],
          ['Source', origin ? sourceName(origin.provider) : 'Imported from your computer'],
          ['Attribution', origin?.attribution ? readableAttribution(origin.attribution) : undefined],
          ['Licence', origin?.license],
          [
            'Text',
            ex && book.format.startsWith('pdf')
              ? `${ex.ocrPages ? `${ex.ocrPages} page(s) read with OCR` : 'Text layer'}${
                  ex.meanConfidence !== undefined ? `, mean confidence ${Math.round(ex.meanConfidence)}%` : ''
                }`
              : undefined,
          ],
          ['Added', new Date(book.addedAt).toLocaleDateString()],
        ]}
      />
      {book.description && <p className="mt-4 text-sm leading-relaxed">{book.description}</p>}
      {origin?.url && (
        <a
          href={origin.url}
          target="_blank"
          rel="noreferrer noopener"
          className="mt-3 inline-block text-xs text-[#8a5a2e] underline"
        >
          Original page ↗
        </a>
      )}
      <button
        onClick={async () => {
          if (!confirm(`Remove “${book.title}”, its reading progress and bookmarks from this computer?`))
            return;
          await deleteBook(book.id);
          onClose();
        }}
        className="mt-8 block text-sm text-red-800 underline"
      >
        Remove from this computer
      </button>
    </>
  );
}

const FORMAT_LABELS: Record<BookRecord['format'], string> = {
  epub: 'EPUB',
  'pdf-text': 'PDF (text)',
  'pdf-ocr': 'PDF (scanned, OCR)',
  'pdf-mixed': 'PDF (text + OCR)',
  html: 'Web chapters',
  text: 'Plain text',
};
