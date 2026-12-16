# Fableframe

A personal, locally hosted cinema and a Sinhala and English digital library with an
immersive, physical-book reader. Runs on your own computer at `localhost`: no
accounts, no database server, no paid services.

**Status:** Phase 0 feasibility tests done (see [docs/phase0-feasibility.md](docs/phase0-feasibility.md)),
the **core book reader (Phase 2)**, the **library dashboard (Phase 3)**, the **cinema (Phase 4)**, the **artistic entrance (Phase 5)** and the **advanced features (Phase 6)** working, with
automated tests and fixes from **testing and optimization (Phase 7)** (see [docs/testing.md](docs/testing.md)):

- Import your own **PDF** (text or scanned) and **EPUB** files — drag and drop.
- **Sinhala OCR** (Tesseract, runs locally) for scanned pages, legacy-font pages
  and Sinhala PDFs whose text layer is broken; low-confidence text is flagged.
- Sinhala text repair (visual-order vowel signs), running header/footer removal,
  chapters from the PDF outline or detected headings.
- Reader: two-page spread, realistic page turns (click corners, drag, keyboard,
  touch), cream paper with **black text**, Vintage / Modern / Night themes, four
  surroundings, fonts (EB Garamond, Georgia, Noto Serif Sinhala), size, spacing,
  margins, alignment, reduced motion, optional page sound, table of contents,
  search in book, bookmarks, original-page view for PDFs, full screen.
- Progress and bookmarks saved locally and restored exactly.
- **Library dashboard (Phase 3):** Sinhala and English books side by side, with
  an English interface (book titles and author names stay in the script the
  catalogue gives, and Sinhala text gets a Sinhala font and taller lines); search
  by anything, title, author, subject or ISBN across Sinhala Wikibooks,
  Internet Archive, Open Library, Google Books and Project Gutenberg, with
  per-source status, language filter and "only books I can read here".
  Sinhala-script searches also find books that catalogues list in English
  letters (මඩොල් දූව → _Maḍol dūva_), and duplicates are merged across
  scripts. Categories (Sinhala novels, short stories, classical, poetry,
  Buddhist, translated…; English genres), authors, book detail panels with
  publisher/pages/editions/formats fetched on demand, and one-click retrieval
  into the reader.
- **Personal lists, all on this computer:** Continue Reading, Favorites, Want to
  Read, Finished (automatic at the end of a book, or marked), My Book
  Collection (imports), Recently Added and Bookmarks (open the reader at the
  bookmark).
- **Wattpad:** a reading list of story links that open on Wattpad. Wattpad's
  terms forbid copying stories, so they are not shown in the reader (see the
  Phase 0 report).

- **Cinema (Phase 4):** movie and series catalogue from TMDB (trending,
  latest, upcoming, top rated, Sinhala cinema), browse with multi-select
  language and genre filters, search, detail pages with cast, trailers,
  recommendations and "where to watch" (JustWatch data via TMDB, shown as
  information only), seasons and episodes. Watchlist, favorites, continue
  watching and watch history, all stored on this computer.
- **Playback only from verified sources.** The media provider engine is
  separate from the catalogue and currently has two providers:
  - Internet Archive feature films, played in-app only when the item states a
    public-domain or Creative Commons licence (others are linked, with the reason).
  - Official trailers through YouTube's privacy-enhanced player.
    You can also play **your own video files** (MP4/WebM), with your own
    .srt/.vtt subtitles. They are not copied or uploaded, and Chromium browsers
    remember the file so it can be resumed. The player has quality, subtitle,
    audio-track (when the file has several) and speed menus, theater and full
    screen, a buffering indicator, error messages with automatic fallback to the
    next copy, resume, auto next episode and keyboard shortcuts. Controls a source
    can't support are hidden; audio and subtitle languages are only shown when
    the source states them.

- **Entrance (Phase 5):** two worlds side by side, a theatre stage (velvet
  curtains, projector beam, film grain) and a lamp-lit bookshelf with a
  hardcover that opens when you point at it. Entering the cinema opens the
  curtains; entering the library opens the book and turns its page. The
  destination loads during the animation, any click or key skips it, and
  **Animations: Auto / On / Off** (Auto follows the system's reduce-motion
  setting) is on the entrance. Shortcuts: <kbd>C</kbd> cinema, <kbd>L</kbd>
  library. "Continue reading / watching" shortcuts appear when you have
  something in progress.
- **Cinema ⇄ Library switch** (bottom left, with a home button to the
  entrance): each environment remembers the page and scroll position you
  left (for the browser session), so switching back returns you there,
  including into the open book.

- **Advanced features (Phase 6):**
  - **Books on screen:** a book's detail panel lists films and series made from
    it. "Confirmed" means TMDB credits the book's author as the source writer;
    "likely" means TMDB marks the title as based on a book; same-title matches
    without that evidence are kept apart as "not confirmed". A film's page
    says which novel it is based on and links back to the book and the
    author's other books in the Library.
  - **For You** (cinema): a release radar (new episodes of series you watch,
    dates for watchlist films), upcoming films in the languages you watch, and
    recommendations explained by the title they came from. Worked out on your
    computer from TMDB data; recommendations from little-known films stay in
    the same language so they do not drift into unrelated blockbusters.
  - **Smarter search:** "sinhala drama movies from the 90s" opens the movie
    catalogue already filtered by language, genre and years (with a link to
    search for the words instead). In the Library, "novels by Martin
    Wickramasinghe" searches by author and "books about Buddhism" by subject.
    A "More by authors you read" shelf appears on the Library home.
  - **Reading and watching statistics:** time read and watched per day (last 30
    days, with a table view), streaks, most read and watched, and the share in
    Sinhala. Reading time counts only while a book is open and you turn pages;
    watching time only while a video plays in a visible tab. Stored in this
    browser only.
  - **Not built:** a local AI assistant. It would need a local model download
    of several gigabytes and a model that handles Sinhala well, and no feature
    here needs one yet. Immersive reading surroundings already exist in the
    reader (Phase 2).

## Run it

Requires Node.js 20+ and a recent browser (Chrome/Edge 119+, Firefox 121+ or Safari 17.4+).

```bash
npm install
```

```bash
cp .env.example .env
```

```bash
npm run dev
```

Open http://127.0.0.1:5173. The backend runs on 127.0.0.1:5174.

Optional free keys in `.env`: `GOOGLE_BOOKS_API_KEY` (Google Books is usually
over quota without one), `FABLEFRAME_CONTACT` (an email or URL; Wikimedia asks
API clients to identify themselves), `TMDB_READ_TOKEN` (required for the cinema: create a free TMDB account, then
copy the **API Read Access Token** from https://www.themoviedb.org/settings/api),
`FABLEFRAME_WATCH_REGION` (two-letter country for "where to watch", default `LK`).

The first OCR run downloads the Sinhala (1.7 MB) and/or English (23 MB) model
once from the official tesseract-ocr repository into `.cache/tessdata`.

Production-style: `npm run build && npm start`, then open http://127.0.0.1:5174.

## Scripts

| Command             |                                |
| ------------------- | ------------------------------ |
| `npm run dev`       | frontend + backend with reload |
| `npm test`          | unit + server tests (Vitest)   |
| `npm run test:e2e`  | browser tests (Playwright)     |
| `npm run test:all`  | both                           |
| `npm run typecheck` | TypeScript checks              |
| `npm run lint`      | ESLint                         |

## Docs

- [Phase 0 feasibility results](docs/phase0-feasibility.md)
- [Architecture and decisions](docs/architecture.md)
- [Testing, results and browser support](docs/testing.md)

All libraries and fonts are free and open source (MIT, Apache-2.0, OFL, BSD).
Content from providers keeps its source and licence; check copyright for your
country (Sri Lanka: author's life + 70 years).
