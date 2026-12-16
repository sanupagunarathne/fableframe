# Phase 0 — Feasibility results

Run on 2026-12-16 from a cloud development container, plus browser tests with
Playwright/Chromium against the running app. "Verified" means it was executed,
not just read about. Fixture books used for the PDF/OCR tests were generated
locally (original Sinhala and English prose, rendered by Chromium), so they are
clean; **real scanned Sinhala books still need to be benchmarked**.

## Summary

| #   | Test                       | Result                                                                                                                                                                                                                                                                                                                                                              |
| --- | -------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 1   | Sinhala book discovery     | **Partly verified.** Internet Archive and Open Library return Sinhala results. Sinhala Wikibooks answered once, then HTTP 429 (rate-limited) from the shared cloud IP. Google Books returned HTTP 429 without an API key. Modern Sinhala fiction: metadata exists (e.g. Open Library lists _Maḍol dūva_, _Apē gama_), but **no freely readable copies** were found. |
| 2   | English book retrieval     | **Verified end to end.** Search → EPUB download (24 MB _Pride and Prejudice_) → parse → 76-entry TOC → reader, in ~9.6 s; re-open from local storage in ~0.27 s.                                                                                                                                                                                                    |
| 3   | Wattpad                    | **Done: in-app reading is not permitted.** Wattpad's terms forbid removing content by any automated or manual method, and there is no public developer API or oEmbed. Implemented as a local reading list that opens stories on Wattpad.                                                                                                                            |
| 4   | Text PDF extraction        | **English: verified** (headings, paragraphs, hyphenation, running headers and page numbers removed). **Sinhala: the text layer is lossy** (see below); handled by automatic OCR fallback.                                                                                                                                                                           |
| 5   | Sinhala OCR                | **Verified on clean synthetic scans:** 92–94 % mean confidence, body text essentially error-free, ≈2.4–4 s per page.                                                                                                                                                                                                                                                |
| 6   | Interactive book rendering | **Verified.** Two-page spread, curl/shadow page turns, corner drag, keyboard, single page in narrow windows, Sinhala shaping, black text on cream paper.                                                                                                                                                                                                            |
| 7   | TMDB catalog               | **Blocked on a free TMDB token** (none configured). Host reachability confirmed.                                                                                                                                                                                                                                                                                    |
| 8   | Remote playback            | **Not started** (Phase 4).                                                                                                                                                                                                                                                                                                                                          |
| 9   | Local persistence          | **Verified.** Reading position, bookmarks, imported books survive reloads; position is stable across resizes and typography changes.                                                                                                                                                                                                                                |

## Book sources (Test 1 / 2)

| Source                                                                      | Reached?               | Findings                                                                                                                                                                                                                                                                                                                                                                                                     |
| --------------------------------------------------------------------------- | ---------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Gutendex (gutendex.com)                                                     | Intermittent           | Worked at first, then timed out for > 60 s. **Added a fallback** to Project Gutenberg's official OPDS search feed.                                                                                                                                                                                                                                                                                           |
| Project Gutenberg                                                           | Yes                    | EPUB3 download works (`/ebooks/{id}.epub3.images` → `/cache/epub/...`). No Sinhala catalog.                                                                                                                                                                                                                                                                                                                  |
| Internet Archive                                                            | Search + metadata: yes | 551 `language:sin` text items. Results include non-book material (software manuals, newspapers), so ranking/filtering matters. Language metadata is inconsistent (`sin`, `Sinhala`, `Sinhalese`) — handled. File downloads redirect to `ia*.archive.org` data nodes: **blocked in this cloud container**, expected to work on a home connection. Lending-library items are detected and marked not readable. |
| Open Library                                                                | Yes                    | Good Sinhala _metadata_ (8,156 works with `language:sin`; romanized titles like _Maḍol dūva_). Sinhala-script queries return nothing; romanized author names work. All Wickramasinghe titles: `no_ebook`.                                                                                                                                                                                                    |
| Sinhala Wikibooks (MediaWiki API)                                           | First request only     | 500+ pages; then HTTP 429 "too many requests" for the shared cloud IP even with a descriptive User-Agent. Wikimedia asks for a User-Agent with contact info: set `FABLEFRAME_CONTACT` in `.env`. Content is CC BY-SA; attribution is stored with each book.                                                                                                                                                  |
| Google Books                                                                | HTTP 429               | The keyless quota is shared and exhausted. A **free API key** (`GOOGLE_BOOKS_API_KEY`) is required for reliable use. Used for metadata/previews only.                                                                                                                                                                                                                                                        |
| E Poth Gula, Lanka Heritage, National Library, Tipitaka.lk, Standard Ebooks | Not yet tested         | No documented APIs; need permission/feeds review (next research step).                                                                                                                                                                                                                                                                                                                                       |

**Conclusion on modern Sinhala fiction:** discovery (metadata) is feasible;
legally readable full text is the real gap. Personal PDF/EPUB import with good
Sinhala OCR is therefore the most important path for modern Sinhala books.

## Sinhala PDF text layers are unreliable (Test 4) — key finding

A Unicode Sinhala PDF printed by Chromium with Noto Serif Sinhala, read with PDF.js:

```
expected : පළමු පරිච්ඡේදය / ගම්මානයේ කෙළවරේ / ආඝ්‍රාණය
extracted: පළමු පරිච්ෙ⍰දය / ගම්මානෙ⍰ ෙකළවෙ⍰ / ආඝ⍰ාණය     (⍰ = U+0000)
```

1. **Visual order**: the kombuva (ෙ ේ ෛ) is stored _before_ its consonant.
   This is repairable — `client/src/processing/sinhala.ts` detects it and
   reorders (unit tested).
2. **Unmapped ligature glyphs**: conjuncts and consonant+vowel ligatures (ඡේ,
   යේ, රේ, ්‍ර…) come out as U+0000 — the letters are _lost_. 11 of 482
   Sinhala characters on page 1 (2.3 %). Not repairable from the text layer.

Decision: for Sinhala PDFs, pages with unmapped glyphs or legacy (FM-style,
non-Unicode) fonts are **sent to OCR automatically**, with a warning in the
import preview. Users can force or disable OCR per import.

## Sinhala OCR (Test 5)

Tesseract.js 7, official `tessdata/main/sin.traineddata` (1.7 MB), LSTM engine,
running locally (worker + WASM served from `/ocr`, model from the local backend).

| Input                                                | Confidence | Speed                         | Notes                                                                                  |
| ---------------------------------------------------- | ---------- | ----------------------------- | -------------------------------------------------------------------------------------- |
| Clean page image (210 dpi, slight rotation and blur) | 93 %       | 2.4 s/page (Node)             | Body text matched the source exactly; errors only on a line cut off by the image edge. |
| 3-page image-only PDF in the browser                 | 92 %       | 12.9 s total incl. model load | Headings detected, chapters rebuilt.                                                   |
| The lossy text PDF above, re-done with OCR           | 94 %       | ~3 s/page                     | Correct text, 3 chapters detected.                                                     |

Tesseract adds U+200C after word-final al-lakuna (`පොත්‌`); it is invisible but
breaks search, so it is stripped. No other "correction" is applied — the
author's wording is never rewritten. Paragraphs under 70 % confidence get a
subtle underline and a tooltip pointing to the original-page view.

**Still to do:** benchmark old/damaged scans and multi-column layouts from real
books; measure speed on your computer.

## Page-flip engine (Test 6)

StPageFlip (`page-flip` 2.0.7, MIT) works well visually but is **unmaintained
since 2022** and has two leaks: `destroy()` leaves its `requestAnimationFrame`
loop and window `resize` listener running. Workarounds in
`client/src/reader/flipbook.ts`: one instance per layout, pages swapped with
`updateFromHtml`, and the loop/listener neutralized on teardown. It also emits
spurious `flip` events (index 0) while loading pages, which overwrote the saved
position — now ignored. Text selection needed a fix too: drags that start inside
the text select it; drags from margins/corners turn the page.

Performance (_Pride and Prejudice_, 826 pages at 1440×900): opens in ~0.27 s
from local storage, all pages paginated in the background in ~5 s, at most 36
pages in the DOM at any time, ~21 MB JS heap.

`react-pageflip` was not used: StPageFlip moves DOM nodes itself, which conflicts
with React rendering, so the reader drives it imperatively.

## Wattpad (Test 3)

Checked on 2026-12-16:

- **Terms of Service** (policies.wattpad.com/terms): _"Don't scrape Wattpad.
  Don't use any kind of software, device or method (whether it's manual or
  automated) to "crawl", "spider" or otherwise remove any content from any part
  of the Site or Services."_ This rules out retrieving chapters for the reader,
  whether directly or through a third-party "Wattpad API" service (those work by
  scraping).
- **Developer API / embedding:** no public developer programme and no oEmbed
  discovery link on story pages.

**Decision (agreed fallback from the project brief):** Fableframe keeps a local
Wattpad reading list. You paste a story or chapter link; the title is taken
from the link itself (no request to Wattpad) and can be edited; you can add a
note such as the part where you stopped; the story opens on Wattpad in a new
tab. A "Search on Wattpad" box opens Wattpad's own search page. Nothing is
downloaded from Wattpad and the reader never shows Wattpad text. If Wattpad
publishes an API or a permitted embed later, a provider can be added behind the
same interface.

## Hosts the app needs

`gutendex.com`, `www.gutenberg.org`, `si.wikibooks.org`, `archive.org` (+
`*.archive.org` download nodes), `openlibrary.org`, `covers.openlibrary.org`,
`www.googleapis.com`, `raw.githubusercontent.com` (one-time OCR model download),
and later `api.themoviedb.org` / `image.tmdb.org`.

## Follow-up findings (Phase 3, 2026-12-16)

- **Sinhala Wikibooks answered normally again** (the earlier HTTP 429 was
  temporary). It holds modern Sinhala novels: collections of **Piyadasa
  Sirisena**'s novels (died 1946, so public domain in Sri Lanka) and drama
  collections, readable in the app as chapters.
- **Romanized catalogue titles.** Open Library lists Sinhala books in ISO 15919
  romanization ("Maḍol dūva", "Apē gama"); other sources use popular spellings
  ("Madol Doova"). A Sinhala-script search now also sends romanized forms, and
  duplicate detection compares titles with a cross-script "sounds alike" key.
  Before: "මඩොල් දූව" found nothing in Open Library; after: it finds
  _Maḍol dūva_ by Martin Wickramasinghe.
- **Author search** for Martin Wickramasinghe returns 20 Open Library records,
  all metadata-only (no readable copies), confirming the gap for modern fiction.
