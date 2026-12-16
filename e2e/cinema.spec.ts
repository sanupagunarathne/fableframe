import { expect, fixture, test } from './support.ts';

// Titles come from the stand-in TMDB (server/src/testing/helpers.ts): invented
// fixtures, not real catalogue data.

test.describe('cinema', () => {
  test('home, title page and the "Based on" note', async ({ page }) => {
    await page.goto('/cinema');
    await expect(page.getByText('Fixture Drama').first()).toBeVisible();
    await page.goto('/cinema/movie/101');
    await expect(page.getByRole('heading', { name: 'Fixture Drama' })).toBeVisible();
    await expect(page.getByText(/Based on the novel by Fixture Novelist/)).toBeVisible();
  });

  test('a filter-only search opens the filtered catalogue', async ({ page }) => {
    await page.goto('/cinema');
    const search = page.getByPlaceholder(/Search, or try/);
    await search.fill('sinhala drama movies from the 90s');
    await search.press('Enter');
    await expect(page).toHaveURL(/\/cinema\/movies\?.*langs=si.*genres=18.*from=1990.*to=1999/);
    await expect(page.getByText('Fixture Drama').first()).toBeVisible();
    // The 1978 film is outside the years and must not be listed.
    await expect(page.getByText('Fixture Classic')).toHaveCount(0);
    await page.getByRole('link', { name: 'Search for these words instead' }).click();
    await expect(page).toHaveURL(/\/cinema\/search\?.*plain=1/);
  });

  test('plays a video file from this computer, with subtitles and keyboard controls', async ({ page }) => {
    // Use the plain file input (the File System Access picker cannot be driven by tests).
    await page.addInitScript(() => delete (window as { showOpenFilePicker?: unknown }).showOpenFilePicker);
    await page.route('**/api/cinema/streams/**', (route) =>
      route.fulfill({ json: { streams: [], external: [], providers: [] } }),
    );
    await page.goto('/cinema/watch/movie/101');
    const [chooser] = await Promise.all([
      page.waitForEvent('filechooser'),
      page.getByText('Play a video file from this computer').click(),
    ]);
    await chooser.setFiles(fixture('clip.webm'));
    const video = page.locator('video');
    await expect
      .poll(() => video.evaluate((v: HTMLVideoElement) => v.currentTime), { timeout: 15_000 })
      .toBeGreaterThan(0.5);
    expect(await video.evaluate((v: HTMLVideoElement) => v.videoWidth)).toBe(320);

    // k pauses; ArrowRight seeks forward 5 s.
    await page.locator('body').press('k');
    await expect.poll(() => video.evaluate((v: HTMLVideoElement) => v.paused)).toBe(true);
    const t = await video.evaluate((v: HTMLVideoElement) => v.currentTime);
    await page.locator('body').press('ArrowRight');
    await expect.poll(() => video.evaluate((v: HTMLVideoElement) => v.currentTime)).toBeGreaterThan(t + 2);

    const [subs] = await Promise.all([
      page.waitForEvent('filechooser'),
      page.getByRole('button', { name: /Add subtitles/ }).click(),
    ]);
    await subs.setFiles(fixture('clip.vtt'));
    await expect.poll(() => video.evaluate((v: HTMLVideoElement) => v.textTracks.length)).toBeGreaterThan(0);
  });

  test('a broken video file shows an error instead of a black screen', async ({ page }) => {
    await page.addInitScript(() => delete (window as { showOpenFilePicker?: unknown }).showOpenFilePicker);
    await page.route('**/api/cinema/streams/**', (route) =>
      route.fulfill({ json: { streams: [], external: [], providers: [] } }),
    );
    await page.goto('/cinema/watch/movie/101');
    const [chooser] = await Promise.all([
      page.waitForEvent('filechooser'),
      page.getByText('Play a video file from this computer').click(),
    ]);
    await chooser.setFiles({ name: 'broken.mp4', mimeType: 'video/mp4', buffer: Buffer.from('not a video') });
    await expect(page.getByText(/can't be played|cannot be played|could not|format/i).first()).toBeVisible({
      timeout: 15_000,
    });
  });

  test('TMDB failing: the page explains and offers a retry; the library still works', async ({ page }) => {
    await page.route('**/api/books/**', (route) =>
      route.fulfill({ json: { query: '', results: [], providers: [] } }),
    );
    let fail = true;
    await page.route('**/api/cinema/home', (route) =>
      fail
        ? route.fulfill({ status: 502, json: { error: 'HTTP 500 (Internal Server Error)' } })
        : route.continue(),
    );
    await page.goto('/cinema');
    const alert = page.getByRole('alert');
    await expect(alert).toContainText('could not be reached');
    await expect(alert).toContainText('HTTP 500');
    fail = false;
    await alert.getByRole('button', { name: 'Try again' }).click();
    await expect(page.getByText('Fixture Drama').first()).toBeVisible();
    // The other world does not depend on TMDB.
    await page.getByRole('button', { name: 'Library', exact: true }).click();
    await expect(page.getByRole('link', { name: 'Sinhala Books' })).toBeVisible();
  });
});
