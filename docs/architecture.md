# Architecture

A modular monolith: a React frontend and a small local Express backend, both on
`127.0.0.1`. No database server, no login, no cloud services.

```
client/            React + TypeScript (Vite)
  entrance/        common dashboard (placeholder until Phase 5)
  library/         Sinhala-first library: layout + routes, search, categories,
                   authors, detail panel, personal lists, Wattpad list, import
  reader/          immersive reader: pagination, page-flip book, controls
  processing/      EPUB parser, PDF.js extraction, Tesseract OCR, Sinhala repair
  db/              IndexedDB (Dexie) tables
  cinema/          placeholder until Phase 4
server/            Express (loopback only)
  providers/       one file per book source, common BookProvider interface
  routes/          /api/books (search, content), /api/ocr (language models)
shared/            types and logic used by both (book model, merge/dedupe,
                   Sinhala transliteration, categories)
```

## Data flow

```
search ─► /api/books/search ─► every provider in parallel ─► normalize ─► merge duplicates ─► rank
open   ─► /api/books/:provider/content ─► EPUB/PDF file (allowlisted hosts only) or HTML chapters
       ─► processing engine in the browser ─► standardized Book ─► IndexedDB ─► reader
import ─► PDF/EPUB file (never leaves the computer) ─► same processing engines
```

## Standardized book model (`shared/book.ts`)

`BookRecord` (metadata) + `Chapter[]` of `Block`s: heading, paragraph (inline
runs with bold/italic, language, OCR confidence, original page), image (local
asset key), scene break. Text is stored as data, never as HTML, and rendered
with `textContent`, so imported or remote HTML can never run scripts.

Reading positions are `{ chapter, block, offset }` — independent of font size or
screen size. Pages are recomputed whenever layout changes.

## Reader

- `paginate.ts` measures real layout in a hidden element and fills fixed-size
  pages, splitting paragraphs only at spaces (Sinhala clusters stay intact),
  keeping headings with the following text, padding chapters to an even page
  count so spreads stay aligned.
- `bookLayout.ts` loads and paginates chapters on demand; the rest are
  paginated in idle time for page numbers.
- `flipbook.ts` shows a sliding window of ≤ 36 pages in StPageFlip and swaps the
  window invisibly when you approach its edge.

## Search across scripts

`shared/transliterate.ts` romanizes Sinhala (ISO 15919, plus a "popular"
spelling) and builds a loose comparison key that ignores the parts that vary
between romanizations (vowel length, w/v, aspiration, doubled letters). The
backend sends Sinhala-script queries in romanized form too, to providers that
declare `romanizedMetadata`, and merges Sinhala books by that key (English books
keep strict matching, so different English titles are never merged).

Categories (`shared/categories.ts`) are lists of real searches: Library of
Congress subject headings (used by Open Library and the Internet Archive) plus
Sinhala keywords for Sinhala sources. There is no hand-made book list.

## Personal lists

IndexedDB table `collections` (Dexie schema v2), keyed by `[list, key]`.
Favorites, Want to read, Finished and Wattpad are stored; Continue reading,
Imported, Recently added and Bookmarks are derived from the books, progress and
bookmark tables. A remote book is saved as a small snapshot of its search
result, under the key `provider:item` — the same id the book gets once it is
retrieved, so the two stay connected. Views update live through
`dexie-react-hooks` (Apache-2.0).

## Cinema

- `server/src/cinema/tmdb.ts`: TMDB client (token from `.env`, responses
  cached in memory), mapped to `shared/cinema.ts` types. Catalogue data only.
- `server/src/cinema/providers/`: the media provider engine. Each provider
  implements `find(query) → { streams, external }` and never touches the
  catalogue. A `StreamSource` states kind (file/hls/youtube), content
  (full/trailer/clip), licence and attribution; `external` lists matches that
  exist but can't be played here, with the reason. Adding a provider means
  adding a file and listing it in `providers/index.ts`.
- Internet Archive: only items in `feature_films` whose `licenseurl` is a
  Creative Commons public-domain/licence URL play in-app; items split into
  several parts are linked instead. Subtitles are fetched through
  `/api/cinema/subtitle` (archive.org only, validated file names, size limit)
  and converted to WebVTT. `.asr.srt` files are labelled as automatic captions.
- Watchmode (paid) is not used. Streaming availability comes from TMDB's
  watch providers (JustWatch data) and is shown as information only.
- Local video files use the File System Access API where available (the file
  handle is kept in IndexedDB; permission is asked again when resuming), with
  a plain file input fallback.

## Entrance and environment switching

- `client/src/world/world.ts`: the animation preference (localStorage), the
  last page per environment (sessionStorage) and scroll positions, and the
  transition currently playing.
- `client/src/world/TransitionLayer.tsx`: one overlay above all routes. It
  covers the screen, navigates while covered (so the destination's data loads
  during the animation), then reveals it. Animations use the Web Animations
  API, so no animation library is needed. GSAP and Motion were considered;
  neither is required for these effects. Any click or key skips.
- The entrance scenery is CSS only (`styles/world.css`): no images to
  download, and it is sharp at any size.

## Phase 6: adaptations, For You, search intent, statistics

- `server/src/cinema/adaptations.ts`: finds films and series made from a book.
  It searches TMDB by the title (and the Sinhala title in English letters),
  then grades each title match: **confirmed** when a source-writer credit
  (Novel, Book, Short Story, Author…) is the same person as the book's author
  (compared across scripts with `looseKey`), **likely** when TMDB's "based on
  novel or book" keyword is present, otherwise **possible**. A leading
  "Author's" is dropped from catalogue titles first.
- `tmdb.ts` `basedOn()` derives the same credit for a film's page.
- `server/src/cinema/foryou.ts`: the client sends compact seeds
  (`type:id:role`, from your watch history and lists; nothing else) and the
  server builds the release radar, upcoming rows and recommendations from TMDB.
  Recommendations must share the seed's original language, or, for well-known
  seeds, a genre; little-known seeds add same-language discover results.
- `shared/intent.ts`: rule-based query understanding (no AI model).
  `parseCinemaQuery` finds languages, genres, decades or year ranges, "new" or
  "best", and movie or series; a query with only filters goes to the browse
  page. `parseBookQuery` handles "by X" and "about X".
- Statistics: `db.activity` (Dexie v4) adds seconds per day, kind and title
  (`logActivity`). `reader/useReadingTime.ts` counts 20 s ticks while the tab
  is visible and there was input in the last 3 minutes; `cinema/Player.tsx`
  reports every 15 s of playback. Charts are plain SVG
  (`components/ActivityChart.tsx`).

## Reliability (Phase 7)

- `server/src/app.ts` builds the Express app; `index.ts` only listens on
  127.0.0.1. Tests start the same app on a free port.
- `server/src/cache.ts`: API responses are cached on disk with a time-to-live;
  an expired copy is served (flagged stale) when a provider fails; at most 500
  entries stay in memory; files older than 30 days, or beyond 200 MB in total,
  are deleted at startup. A cache write that fails never fails the request.
- Each world and page is a separate chunk loaded on first visit
  (`React.lazy`), inside an error boundary
  (`client/src/components/ErrorBoundary.tsx`) that turns a crash or a missing
  chunk into a recovery screen.
- Failed cinema requests carry their HTTP status, so the page can say what
  went wrong (server not running, TMDB busy, offline, rate limited) and offer
  "Try again". See [testing.md](testing.md).

## Storage

- `localStorage`: reader preferences (Zustand `persist`).
- IndexedDB via Dexie: books, chapters, images, optional original files,
  progress, bookmarks, OCR cache, collections, watch progress, cinema lists,
  local video file handles and their subtitles, and reading/watching time per day. Dexie was adopted because it makes compound
  keys and transactions much simpler; it is small and Apache-2.0.

## Decisions that differ from the original proposal

| Proposal                  | Decision                                  | Why                                                                                                                                                                                                          |
| ------------------------- | ----------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Foliate.js for EPUB       | Own small EPUB parser (JSZip + DOMParser) | Foliate's strength is its own paginated renderer, which would compete with the page-flip book. We need EPUB content as data for our own pagination. Foliate/Readest remain references for annotations later. |
| Readest components        | Not integrated                            | Readest is a full Tauri app (AGPL-3.0); embedding its code would bring AGPL obligations and a second reader engine.                                                                                          |
| react-pageflip            | StPageFlip used directly                  | The library moves DOM nodes itself, which fights React.                                                                                                                                                      |
| DOMPurify for remote HTML | Not needed                                | HTML is parsed in an inert document and converted to data; it is never inserted into the page.                                                                                                               |
| Gutendex only             | Gutendex + Gutenberg OPDS fallback        | Gutendex was unreachable for long periods during testing.                                                                                                                                                    |
| GSAP / Motion             | Web Animations API                        | Built into browsers; enough for the curtain, book and page transitions with skip/cancel control, and adds nothing to the bundle. GSAP is free but not open source.                                           |

## Security

Backend binds to `127.0.0.1`; content download is restricted per provider to
an allowlist of hosts, checked on every redirect hop (not an open proxy); file
size and content-type checks; API keys only in `.env` (git-ignored).
