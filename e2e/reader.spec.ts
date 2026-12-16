import {
  brokenPdf,
  epub,
  expect,
  importBook,
  largePdf,
  saveAndOpen,
  scannedSinhalaPdf,
  SINHALA_OCR_WORDS,
  SINHALA_SENTENCE,
  sinhalaPdf,
  test,
  visiblePageText,
} from './support.ts';

test.describe('import and read', () => {
  test('EPUB: imports, turns pages with the keyboard, never runs scripts from the book', async ({ page }) => {
    const dialog = await importBook(page, await epub());
    await expect(dialog.getByLabel('Title')).toHaveValue('The Fixture Lighthouse');
    await expect(dialog.getByText('Chapters')).toBeVisible();
    await saveAndOpen(page, dialog);

    await expect.poll(() => visiblePageText(page)).toContain('Chapter 1');
    const footer = page.locator('footer');
    const before = await footer.innerText();
    await page.keyboard.press('ArrowRight');
    await expect(footer).not.toHaveText(before);
    await page.keyboard.press('ArrowLeft');
    await expect(footer).toHaveText(before);

    // Jump to chapter 2 (the one with a script) through the table of contents.
    await page.getByRole('button', { name: 'Contents' }).click();
    await page.getByRole('complementary', { name: 'Table of contents' }).getByText('Chapter 2').click();
    await expect.poll(() => visiblePageText(page)).toContain('albatrosses');
    expect(
      await page.evaluate(() => (window as { __epubScriptRan?: boolean }).__epubScriptRan),
    ).toBeUndefined();
    expect(await page.locator('.ff-stage script, .ff-stage [onerror]').count()).toBe(0);
  });

  test('progress and bookmarks survive a reload (local storage)', async ({ page }) => {
    const dialog = await importBook(page, await epub());
    await saveAndOpen(page, dialog);
    for (let i = 0; i < 3; i++) await page.keyboard.press('ArrowRight');
    await page.waitForTimeout(400);
    const where = await page.locator('footer').innerText();

    await page.getByRole('button', { name: 'Bookmarks' }).click();
    await page.getByRole('button', { name: 'Bookmark this page' }).click();
    const panel = page.getByRole('complementary', { name: 'Bookmarks' });
    await expect(panel.getByRole('button', { name: 'Delete bookmark' })).toHaveCount(1);

    // Let the debounced progress save happen, then reload.
    await page.waitForTimeout(1500);
    await page.reload();
    await expect(page.getByText('Opening the book…')).toHaveCount(0, { timeout: 30_000 });
    await expect(page.locator('footer')).toHaveText(where);
    await page.getByRole('button', { name: 'Bookmarks' }).click();
    await expect(panel.getByRole('button', { name: 'Delete bookmark' })).toHaveCount(1);

    // The book is on the Library home after leaving the reader.
    await page.getByRole('link', { name: 'Back to library' }).click();
    await expect(page.getByText('The Fixture Lighthouse').first()).toBeVisible();
  });

  test('Sinhala EPUB: Unicode text is kept exactly and shown in a Sinhala font', async ({ page }) => {
    const dialog = await importBook(page, await epub('si'));
    await expect(dialog.getByLabel('Title')).toHaveValue('මඩොල් දූව (පරීක්ෂණ)');
    await saveAndOpen(page, dialog);
    const text = (await visiblePageText(page)).replace(/\s+/g, ' ');
    expect(text).toContain(SINHALA_SENTENCE);
    const paragraph = page.locator('.ff-stage .ff-page p', { hasText: 'මඩොල් දූව' }).first();
    expect(await paragraph.evaluate((el) => getComputedStyle(el).fontFamily)).toMatch(/Sinhala/i);
    expect(await page.evaluate(() => document.fonts.check('16px "Noto Serif Sinhala"', 'ශ්‍රී'))).toBe(true);
    // The title bar marks the Sinhala title as Sinhala.
    await expect(page.locator('header [lang="si"]')).toContainText('මඩොල් දූව');
  });

  test('Sinhala PDF with a broken text layer: detected, and OCR restores the lost letters', async ({
    page,
    browser,
  }) => {
    // Browsers print Sinhala conjuncts as glyphs with no Unicode mapping, so the
    // text layer loses letters. The default (Automatic) OCR setting re-reads those pages.
    test.setTimeout(240_000);
    const dialog = await importBook(page, await sinhalaPdf(browser), { language: 'si' });
    await expect(dialog.getByText(/letters missing from the PDF's text layer/)).toBeVisible({
      timeout: 200_000,
    });
    await saveAndOpen(page, dialog);
    const text = await visiblePageText(page);
    expect(text).not.toContain('\uFFFD');
    for (const word of ['මාර්ටින්', 'මඩොල්', 'නවකතාවකි']) expect(text).toContain(word);
  });

  test('large PDF (400 pages) imports and opens in reasonable time', async ({ page, browser }) => {
    test.setTimeout(240_000);
    const file = await largePdf(browser, 400);
    const t0 = Date.now();
    const dialog = await importBook(page, file, { language: 'en', ocr: 'never', keepOriginal: false });
    await expect(dialog.getByRole('button', { name: 'Save & open' })).toBeVisible({ timeout: 180_000 });
    const importMs = Date.now() - t0;
    await saveAndOpen(page, dialog);
    const openMs = Date.now() - t0 - importMs;
    test.info().annotations.push({ type: 'timing', description: `import ${importMs} ms, open ${openMs} ms` });
    console.log(`large PDF: import ${importMs} ms, open ${openMs} ms`);
    await expect.poll(() => visiblePageText(page)).toContain('Page 1.');
    // Jump near the end through the table of contents and keep turning pages.
    await page.getByRole('button', { name: 'Contents' }).click();
    await page.getByRole('complementary', { name: 'Table of contents' }).getByText('Part 20').click();
    await expect.poll(() => visiblePageText(page)).toContain('Page 381.');
    const memory = await page.evaluate(
      () => (performance as { memory?: { usedJSHeapSize: number } }).memory?.usedJSHeapSize,
    );
    if (memory) console.log(`large PDF: JS heap ${Math.round(memory / 1e6)} MB`);
    expect(importMs).toBeLessThan(120_000);
  });

  test('a broken PDF gives a clear error and the dialog stays usable', async ({ page }) => {
    const dialog = await importBook(page, await brokenPdf());
    await expect(dialog.getByText(/could not|can't|cannot|invalid|damaged/i)).toBeVisible({
      timeout: 30_000,
    });
    await expect(dialog.getByText('Drop a PDF or EPUB here')).toBeVisible();
  });

  test('Sinhala OCR reads a scanned page', async ({ page, browser }) => {
    // Downloads the Sinhala model (1.7 MB) on the first run.
    test.setTimeout(240_000);
    const dialog = await importBook(page, await scannedSinhalaPdf(browser), { language: 'si' });
    await expect(dialog.getByText('OCR confidence')).toBeVisible({ timeout: 200_000 });
    const confidence = Number((await dialog.getByText(/% over/).innerText()).match(/(\d+)%/)?.[1]);
    console.log(`OCR confidence ${confidence}%`);
    await saveAndOpen(page, dialog);
    const text = await visiblePageText(page);
    const found = SINHALA_OCR_WORDS.filter((w) => text.includes(w));
    console.log(`OCR found ${found.length}/${SINHALA_OCR_WORDS.length}: ${found.join(' ')}`);
    expect(found.length).toBeGreaterThanOrEqual(3);
  });
});
