import { test as base, expect, type Browser, type Page } from '@playwright/test';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import JSZip from 'jszip';

/**
 * Shared helpers for the end-to-end tests. Every test runs in a fresh browser
 * profile (empty IndexedDB and localStorage). Reduced motion is on unless a
 * test turns it off, so screen transitions do not slow the tests down.
 */
export const test = base.extend<object>({
  contextOptions: async ({ contextOptions }, use) => use({ reducedMotion: 'reduce', ...contextOptions }),
});
export { expect };

const generated = join(process.cwd(), 'test-results', 'fixtures');
export const fixture = (name: string) => join(process.cwd(), 'e2e', 'fixtures', name);

/** Text used in the Sinhala fixtures, checked character for character after import. */
export const SINHALA_SENTENCE = 'මාර්ටින් වික්‍රමසිංහ ලියූ මඩොල් දූව ශ්‍රී ලංකාවේ ප්‍රසිද්ධ නවකතාවකි.';
export const SINHALA_OCR_WORDS = ['ගම', 'පොත', 'ලංකාව', 'කතාව'];

const sinhalaFont = () =>
  readFileSync(
    join(
      process.cwd(),
      'node_modules/@fontsource/noto-sans-sinhala/files/noto-sans-sinhala-sinhala-400-normal.woff2',
    ),
  ).toString('base64');

const pageCss = (size = 'A5') => `
  @font-face { font-family: Sinhala; src: url(data:font/woff2;base64,${sinhalaFont()}) format('woff2'); }
  @page { size: ${size}; margin: 18mm; }
  body { font: 13pt/1.6 Georgia, Sinhala, serif; }
  section { break-after: page; }
`;

/** Creates a generated fixture once per run (PDFs are rendered by the browser itself). */
async function once(name: string, make: (path: string) => Promise<void>) {
  mkdirSync(generated, { recursive: true });
  const path = join(generated, name);
  if (!existsSync(path)) await make(path);
  return path;
}

async function printPdf(browser: Browser, html: string, path: string) {
  const page = await browser.newPage();
  await page.setContent(html);
  await page.evaluate(() => document.fonts.ready);
  await page.pdf({ path, format: 'A5', preferCSSPageSize: true });
  await page.close();
}

/** A text PDF in Sinhala Unicode, three chapters. */
export const sinhalaPdf = (browser: Browser) =>
  once('sinhala-text.pdf', (path) =>
    printPdf(
      browser,
      `<style>${pageCss()}</style>` +
        [1, 2, 3]
          .map(
            (n) =>
              `<section lang="si"><h1>පරිච්ඡේදය ${n}</h1>` +
              `<p>${SINHALA_SENTENCE}</p>`.repeat(6) +
              '</section>',
          )
          .join(''),
      path,
    ),
  );

/** A long English text PDF: `pages` pages, a heading every 20 pages. */
export const largePdf = (browser: Browser, pages = 400) =>
  once(`large-${pages}.pdf`, (path) => {
    const para =
      'The lighthouse keeper wrote the weather in a ledger every evening, and the ledger grew heavier each year. ';
    const html = Array.from(
      { length: pages },
      (_, i) =>
        `<section>${i % 20 === 0 ? `<h1>Part ${i / 20 + 1}</h1>` : ''}<p>Page ${i + 1}. ${para.repeat(5)}</p></section>`,
    ).join('');
    return printPdf(browser, `<style>${pageCss()}</style>${html}`, path);
  });

/** A scanned page: Sinhala text rendered to an image, then placed in a PDF with no text layer. */
export const scannedSinhalaPdf = (browser: Browser) =>
  once('sinhala-scanned.pdf', async (path) => {
    const page = await browser.newPage({ viewport: { width: 874, height: 1240 } });
    await page.setContent(
      `<style>${pageCss()} body{margin:70px;font-size:30px;line-height:1.9;font-family:Sinhala}</style>` +
        `<div lang="si">${['ගම අසල ගඟක් ගලා යයි.', 'මම පොත කියවමි.', 'ලංකාව ලස්සන රටකි.', 'මේ කතාව හොඳයි.']
          .map((l) => `<p>${l}</p>`)
          .join('')}</div>`,
    );
    await page.evaluate(() => document.fonts.ready);
    const jpeg = (await page.screenshot({ type: 'jpeg', quality: 80 })).toString('base64');
    await page.setContent(
      `<style>@page{size:874px 1240px;margin:0}body{margin:0}img{display:block;width:874px;height:1240px}</style><img src="data:image/jpeg;base64,${jpeg}">`,
    );
    await page.pdf({ path, width: '874px', height: '1240px', printBackground: true });
    await page.close();
  });

/**
 * A small EPUB with three chapters. Chapter 2 carries a script and an inline
 * event handler: an imported book must never run code.
 */
export const epub = (language: 'en' | 'si' = 'en') =>
  once(`book-${language}.epub`, async (path) => {
    const si = language === 'si';
    const zip = new JSZip();
    zip.file('mimetype', 'application/epub+zip', { compression: 'STORE' });
    zip.file(
      'META-INF/container.xml',
      `<?xml version="1.0"?><container version="1.0" xmlns="urn:oasis:names:tc:opendocument:xmlns:container"><rootfiles><rootfile full-path="OEBPS/content.opf" media-type="application/oebps-package+xml"/></rootfiles></container>`,
    );
    const chapters = [1, 2, 3];
    zip.file(
      'OEBPS/content.opf',
      `<?xml version="1.0"?><package xmlns="http://www.idpf.org/2007/opf" version="3.0" unique-identifier="id"><metadata xmlns:dc="http://purl.org/dc/elements/1.1/"><dc:identifier id="id">fixture-1</dc:identifier><dc:title>${si ? 'මඩොල් දූව (පරීක්ෂණ)' : 'The Fixture Lighthouse'}</dc:title><dc:creator>${si ? 'මාර්ටින් වික්‍රමසිංහ' : 'Test Author'}</dc:creator><dc:language>${language}</dc:language></metadata><manifest>${chapters
        .map((n) => `<item id="c${n}" href="c${n}.xhtml" media-type="application/xhtml+xml"/>`)
        .join(
          '',
        )}<item id="nav" href="nav.xhtml" media-type="application/xhtml+xml" properties="nav"/></manifest><spine>${chapters
        .map((n) => `<itemref idref="c${n}"/>`)
        .join('')}</spine></package>`,
    );
    zip.file(
      'OEBPS/nav.xhtml',
      `<?xml version="1.0"?><html xmlns="http://www.w3.org/1999/xhtml" xmlns:epub="http://www.idpf.org/2007/ops"><body><nav epub:type="toc"><ol>${chapters
        .map((n) => `<li><a href="c${n}.xhtml">Chapter ${n}</a></li>`)
        .join('')}</ol></nav></body></html>`,
    );
    const words = si
      ? SINHALA_SENTENCE + ' '
      : 'The keeper climbed the stairs and lit the lamp while the sea rolled grey below the rocks. ';
    for (const n of chapters)
      zip.file(
        `OEBPS/c${n}.xhtml`,
        `<?xml version="1.0"?><html xmlns="http://www.w3.org/1999/xhtml" lang="${language}"><body><h1>Chapter ${n}</h1>${
          n === 2
            ? `<script>window.__epubScriptRan = true</script><img src="missing.png" onerror="window.__epubScriptRan = true"/><p>Unique marker sentence about albatrosses.</p>`
            : ''
        }${`<p>${words.repeat(8)}</p>`.repeat(12)}</body></html>`,
      );
    writeFileSync(path, await zip.generateAsync({ type: 'nodebuffer' }));
  });

/** Not a PDF at all, but named like one. */
export const brokenPdf = () =>
  once('broken.pdf', async (path) => writeFileSync(path, '%PDF-1.4\nthis is not really a pdf\n%%EOF'));

/** Imports a file through the Library's import dialog and opens it in the reader. */
export async function importBook(
  page: Page,
  file: string,
  opts: { language?: 'si' | 'en' | 'mixed'; ocr?: 'auto' | 'always' | 'never'; keepOriginal?: boolean } = {},
) {
  await mockBookSources(page);
  await page.goto('/library');
  await page
    .locator('header')
    .getByRole('button', { name: /Import/ })
    .click();
  const dialog = page.getByRole('dialog', { name: 'Import a book' });
  if (opts.language) await dialog.getByLabel('Main language').selectOption(opts.language);
  if (opts.ocr) await dialog.getByLabel('OCR for scanned pages').selectOption(opts.ocr);
  if (opts.keepOriginal === false) await dialog.getByRole('checkbox').uncheck();
  await dialog.locator('input[type=file]').setInputFiles(file);
  return dialog;
}

export async function saveAndOpen(page: Page, dialog: ReturnType<Page['getByRole']>, timeout = 60_000) {
  await dialog.getByRole('button', { name: 'Save & open' }).click({ timeout });
  await expect(page).toHaveURL(/\/library\/read\//);
  await expect(page.getByText('Opening the book…')).toHaveCount(0, { timeout: 30_000 });
}

/** Text currently visible on the open book pages. */
export const visiblePageText = (page: Page) =>
  page.evaluate(() =>
    [...document.querySelectorAll('.ff-stage .ff-page')]
      .filter((el) => {
        const r = el.getBoundingClientRect();
        return getComputedStyle(el).display !== 'none' && r.width > 0 && r.left < innerWidth && r.right > 0;
      })
      .map((el) => (el as HTMLElement).innerText)
      .join('\n'),
  );

/**
 * TEST FIXTURES for the online book sources, answered in the browser so
 * library tests do not depend on Open Library, Internet Archive and others
 * being up. "Offline source" is reported as down on purpose.
 */
export async function mockBookSources(page: Page) {
  const book = (id: string, title: string, authors: string[], language: 'si' | 'en') => ({
    provider: 'fixture',
    providerItemId: id,
    title,
    authors,
    language,
    readable: 'details-only',
  });
  const results = [
    book('1', 'මඩොල් දූව', ['මාර්ටින් වික්‍රමසිංහ'], 'si'),
    book('2', 'Pride and Prejudice', ['Jane Austen'], 'en'),
  ].map((b) => ({ key: b.providerItemId, primary: b, sources: [b] }));
  await page.route('**/api/books/**', async (route) => {
    const url = new URL(route.request().url());
    if (url.pathname.endsWith('/search') || url.pathname.includes('/browse/')) {
      const q = url.searchParams.get('q') ?? '';
      const lang = url.searchParams.get('lang');
      return route.fulfill({
        json: {
          query: q,
          field: 'any',
          results: results.filter(
            (r) => (!lang || lang === 'all' || r.primary.language === lang) && !/nothingmatches/.test(q),
          ),
          providers: [
            { provider: 'fixture', name: 'Fixture source', ok: true, count: 2 },
            { provider: 'down', name: 'Offline source', ok: false, count: 0, error: 'HTTP 503' },
          ],
        },
      });
    }
    if (url.pathname.endsWith('/details')) return route.fulfill({ json: {} });
    return route.fulfill({ status: 404, json: { error: 'Not in fixtures' } });
  });
  await page.route('**/api/cinema/adaptations**', (route) => route.fulfill({ json: { items: [] } }));
}
