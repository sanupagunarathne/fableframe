import AxeBuilder from '@axe-core/playwright';
import type { Page } from '@playwright/test';
import { epub, expect, importBook, mockBookSources, saveAndOpen, test } from './support.ts';

const noSinhalaIn = async (page: Page, selector: string) =>
  expect(await page.locator(selector).first().innerText()).not.toMatch(/[඀-෿]/);

test.describe('entrance and switching', () => {
  test('keyboard only: Tab to a world, Enter, and the switch returns to the entrance', async ({ page }) => {
    await mockBookSources(page);
    await page.goto('/');
    const library = page.getByRole('link', { name: /Enter Library/ });
    for (let i = 0; i < 10 && !(await library.evaluate((el) => el === document.activeElement)); i++)
      await page.keyboard.press('Tab');
    await expect(library).toBeFocused();
    // The focused control is visibly marked.
    const outline = await library.evaluate((el) => {
      const s = getComputedStyle(el);
      return s.outlineStyle !== 'none' && parseFloat(s.outlineWidth) > 0 ? 'outline' : s.boxShadow;
    });
    expect(outline).not.toBe('none');
    await page.keyboard.press('Enter');
    await expect(page).toHaveURL(/\/library/);
    await page.goto('/');
    await expect(page.getByRole('link', { name: /Enter Cinema/ })).toBeVisible();
    await page.keyboard.press('c');
    await expect(page).toHaveURL(/\/cinema/);
  });

  test('reduced motion: no transition overlay plays', async ({ page }) => {
    await page.goto('/');
    await page.getByRole('link', { name: /Enter Cinema/ }).click();
    await expect(page).toHaveURL(/\/cinema/);
    expect(await page.locator('.ff-transition').count()).toBe(0);
  });

  test('full motion: the curtain transition plays and any key skips it', async ({ browser }) => {
    const context = await browser.newContext({ reducedMotion: 'no-preference' });
    const page = await context.newPage();
    await page.goto('/');
    await page.getByRole('link', { name: /Enter Cinema/ }).click();
    await expect(page.locator('.ff-transition')).toHaveCount(1);
    await page.keyboard.press('Escape');
    await expect(page.locator('.ff-transition')).toHaveCount(0, { timeout: 3000 });
    await expect(page).toHaveURL(/\/cinema/);
    await context.close();
  });

  test('the Animations: Off choice is remembered', async ({ browser }) => {
    const context = await browser.newContext({ reducedMotion: 'no-preference' });
    const page = await context.newPage();
    await page.goto('/');
    await page.getByRole('group', { name: 'Animations' }).getByRole('button', { name: 'Off' }).click();
    await page.reload();
    await page.getByRole('link', { name: /Enter Library/ }).click();
    expect(await page.locator('.ff-transition').count()).toBe(0);
    await context.close();
  });
});

test.describe('library', () => {
  test('English interface, Sinhala titles kept and marked as Sinhala', async ({ page }) => {
    await mockBookSources(page);
    await page.goto('/library');
    await noSinhalaIn(page, 'aside');
    await page.goto('/library/search?q=madol&lang=all&by=any');
    const title = page.getByText('මඩොල් දූව').first();
    await expect(title).toBeVisible();
    expect(await title.evaluate((el) => el.closest('[lang]')?.getAttribute('lang'))).toBe('si');
    // A source that is down is reported, the others still answer.
    await expect(page.getByText(/Offline source/)).toBeVisible();
    await expect(page.getByText('Pride and Prejudice').first()).toBeVisible();
  });

  test('no results: an empty state, not a blank page', async ({ page }) => {
    await mockBookSources(page);
    await page.goto('/library/search?q=nothingmatches&lang=all&by=any');
    await expect(page.getByText(/no books|nothing found|no results/i).first()).toBeVisible();
  });

  test('book sources unreachable: the search explains and offers a retry', async ({ page }) => {
    let down = true;
    await mockBookSources(page);
    await page.route('**/api/books/search**', (route) =>
      down ? route.abort('connectionrefused') : route.fallback(),
    );
    await page.goto('/library/search?q=madol&lang=all&by=any');
    const alert = page.getByRole('alert');
    await expect(alert).toBeVisible();
    down = false;
    await alert.getByRole('button', { name: 'Try again' }).click();
    await expect(page.getByText('Pride and Prejudice').first()).toBeVisible();
  });

  test('offline: imported books still open and read', async ({ page }) => {
    const dialog = await importBook(page, await epub());
    await saveAndOpen(page, dialog);
    await page.keyboard.press('ArrowRight');
    await page.waitForTimeout(300);
    const where = await page.locator('footer').innerText();
    // Cut every request to the backend, as if the server and network were gone.
    await page.route('**/api/**', (route) => route.abort('internetdisconnected'));
    await page.getByRole('link', { name: 'Back to library' }).click();
    await page.getByText('The Fixture Lighthouse').first().click();
    await expect(page).toHaveURL(/\/library\/read\//);
    await expect(page.getByText('Opening the book…')).toHaveCount(0, { timeout: 30_000 });
    await expect(page.locator('footer')).toHaveText(where);
  });
});

test.describe('accessibility (axe-core, WCAG A/AA)', () => {
  for (const path of ['/', '/library', '/library/stats', '/cinema', '/cinema/movie/101', '/cinema/stats']) {
    test(`no serious or critical violations on ${path}`, async ({ page }) => {
      await mockBookSources(page);
      await page.goto(path);
      await page.waitForLoadState('networkidle');
      const results = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa']).analyze();
      const bad = results.violations.filter((v) => v.impact === 'serious' || v.impact === 'critical');
      const summary = bad.map(
        (v) =>
          `${v.id} (${v.impact}): ${v.help} — ${v.nodes
            .slice(0, 3)
            .map((n) => n.target.join(' '))
            .join(' | ')}`,
      );
      expect(summary, summary.join('\n')).toEqual([]);
    });
  }
});

test.describe('responsive layout', () => {
  const sizes = [
    { name: 'phone', width: 375, height: 740 },
    { name: 'tablet', width: 820, height: 1180 },
  ];
  for (const size of sizes)
    for (const path of [
      '/',
      '/library',
      '/library/search?q=madol&lang=all&by=any',
      '/cinema',
      '/cinema/movie/101',
      '/cinema/stats',
    ])
      test(`${size.name}: nothing wider than the screen on ${path}`, async ({ page }) => {
        await mockBookSources(page);
        await page.setViewportSize(size);
        await page.goto(path);
        await page.waitForLoadState('networkidle');
        const overflow = await page.evaluate(() => {
          const wide = [...document.querySelectorAll('body *')]
            .filter((el) => {
              const r = el.getBoundingClientRect();
              const s = getComputedStyle(el);
              // Horizontal scrollers (shelves, rows) are fine: they are clipped by their parent.
              return (
                r.width > 0 &&
                r.right > innerWidth + 1 &&
                s.position !== 'fixed' &&
                !el.closest('[data-scroll-row], .overflow-x-auto, .overflow-hidden, .overflow-x-hidden')
              );
            })
            .slice(0, 5)
            .map((el) => `${el.tagName.toLowerCase()}.${String(el.className).slice(0, 60)}`);
          return { scroll: document.documentElement.scrollWidth - innerWidth, wide };
        });
        expect(overflow.scroll, overflow.wide.join('\n')).toBeLessThanOrEqual(1);
      });

  test('phone: the reader shows one page at a time and turns by swipe-sized taps', async ({ page }) => {
    await page.setViewportSize({ width: 375, height: 740 });
    const dialog = await importBook(page, await epub());
    await saveAndOpen(page, dialog);
    expect(await page.locator('.ff-page--single').count()).toBeGreaterThan(0);
    const footer = page.locator('footer');
    const before = await footer.innerText();
    await page.getByRole('button', { name: 'Next page' }).click();
    await expect(footer).not.toHaveText(before);
  });
});

test.describe('error handling', () => {
  test('a page that fails to load shows a recovery screen instead of a blank app', async ({ page }) => {
    await page.goto('/cinema');
    await expect(page.getByText('Fixture Drama').first()).toBeVisible();
    // Simulate a missing page file (e.g. Fableframe was rebuilt while the tab was open).
    await page.route(/\/assets\/StatsView-.*\.js$/, (route) => route.abort());
    await page.getByRole('link', { name: 'Stats' }).click();
    const alert = page.getByRole('alert');
    await expect(alert).toContainText('This page stopped working');
    await expect(alert).toContainText('Reloading fixes it');
    await page.unrouteAll();
    await alert.getByRole('link', { name: 'Go to the entrance' }).click();
    await expect(page.getByRole('link', { name: /Enter Cinema/ })).toBeVisible();
  });
});

test.describe('performance budget', () => {
  test('the entrance downloads only what it needs and paints quickly', async ({ page }) => {
    const scripts: { url: string; bytes: number }[] = [];
    page.on('response', async (r) => {
      if (r.request().resourceType() === 'script')
        scripts.push({
          url: new URL(r.url()).pathname,
          bytes: (await r.body().catch(() => Buffer.alloc(0))).length,
        });
    });
    await page.goto('/');
    await page.waitForLoadState('networkidle');
    const total = scripts.reduce((n, s) => n + s.bytes, 0);
    const paint = await page.evaluate(
      () => performance.getEntriesByName('first-contentful-paint')[0]?.startTime ?? 0,
    );
    console.log(
      `entrance: ${scripts.length} scripts, ${Math.round(total / 1024)} KB, first paint ${Math.round(paint)} ms`,
    );
    // Neither the reader (PDF.js) nor either world is loaded on the entrance.
    expect(scripts.map((s) => s.url).join(' ')).not.toMatch(/pdf|ReaderPage|CinemaHome|LibraryLayout/);
    expect(total).toBeLessThan(450 * 1024);
    expect(paint).toBeLessThan(2000);
  });
});
