# Fableframe

A personal, locally hosted cinema and **Sinhala-first** digital library with an
immersive, physical-book reader. Runs on your own computer at `localhost`: no
accounts, no database server, no paid services.

**Status:** Phase 0 feasibility tests done (see [docs/phase0-feasibility.md](docs/phase0-feasibility.md)),
the **core book reader (Phase 2)** and the **library dashboard (Phase 3)** working:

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
- **Library dashboard (Phase 3):** Sinhala-first home and navigation; search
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

Cinema (Phase 4) and the animated entrance (Phase 5) are placeholders.

## Run it

Requires Node.js 20+.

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
API clients to identify themselves), `TMDB_READ_TOKEN` (for the cinema, later).

The first OCR run downloads the Sinhala (1.7 MB) and/or English (23 MB) model
once from the official tesseract-ocr repository into `.cache/tessdata`.

Production-style: `npm run build && npm start`, then open http://127.0.0.1:5174.

## Scripts

| Command             |                                |
| ------------------- | ------------------------------ |
| `npm run dev`       | frontend + backend with reload |
| `npm test`          | unit tests (Vitest)            |
| `npm run typecheck` | TypeScript checks              |
| `npm run lint`      | ESLint                         |

## Docs

- [Phase 0 feasibility results](docs/phase0-feasibility.md)
- [Architecture and decisions](docs/architecture.md)

All libraries and fonts are free and open source (MIT, Apache-2.0, OFL, BSD).
Content from providers keeps its source and licence; check copyright for your
country (Sri Lanka: author's life + 70 years).
