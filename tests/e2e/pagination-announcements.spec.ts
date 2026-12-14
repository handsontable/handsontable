import type { Page } from '@playwright/test';
import { test, expect, THEMES_TAG } from '../fixtures/test';
import { PaginationPagerPage } from '../fixtures/pages/PaginationPagerPage';
import { DataProviderSheetsBarPage } from '../fixtures/pages/DataProviderSheetsBarPage';
import {
  assertiveAnnouncements,
  politeAnnouncements,
  recordAnnouncements,
  settleAnnouncements,
} from '../fixtures/announcements';

/**
 * The slice of the fixture's grid the evaluate callbacks reach. Not an `interface Window` augmentation:
 * `windowTypes.ts` owns that and declares `hot` with another shape.
 */
interface PagerWindow {
  hot: {
    getPlugin(name: 'filters'): { addCondition(column: number, name: string, args: unknown[]): void; filter(): void };
    getSettings(): { pagination: Record<string, unknown> };
    getSourceData(): unknown[][];
    destroy(): void;
    updateSettings(settings: Record<string, unknown>): void;
    selectCell(row: number, column: number): void;
    setDataAtCell(changes: [number, number, unknown][]): void;
    getDataAtCell(row: number, column: number): unknown;
    countRows(): number;
    refreshDimensions(): void;
  };
  Handsontable: new(element: Element, settings: Record<string, unknown>) => PagerWindow['hot'];
  htTestLicenseKey: string;
}

/**
 * The pager announces "Page X of Y" when the page or the page count changes, once per change. A recompute
 * that leaves both as they were (the first state on load, a filter that keeps the count, an edit with the
 * auto page size, a settings update that re-sends the same options) announces nothing: a screen reader
 * user hears one message per action, and a redundant one would also replace whatever the grid announced
 * just before it.
 *
 * The page is a status message, so it goes to the polite live region and never interrupts what the screen
 * reader is saying: every test also ends with the assertive region empty.
 *
 * Every test that expects silence ends on a page turn that announces exactly once, the positive control
 * that proves the recorder sees the announcer.
 *
 * Fixture data: 100 rows, page size 10.
 */
test.describe('Pagination announcements', { tag: THEMES_TAG }, () => {
  let pager: PaginationPagerPage;

  /**
   * Turns to page 2 with the pager button and expects exactly one more announcement, of that page.
   *
   * @param {string[]} before The announcements recorded before the turn.
   */
  async function expectPageTurnAnnouncedOnce(before: string[]): Promise<void> {
    await pager.go('next', 2);
    await settleAnnouncements(pager.page);

    // Read after the turn: the auto page size counts the pages again for the rows of each page.
    const { totalPages } = await pager.paginationData();

    expect(await politeAnnouncements(pager.page)).toEqual([...before, `Page 2 of ${totalPages}`]);
  }

  test.beforeEach(async({ page, theme, bundle }) => {
    pager = new PaginationPagerPage(page, theme, bundle);
    await recordAnnouncements(page);
  });

  test.afterEach(async({ page }) => {
    await settleAnnouncements(page);
    expect(await assertiveAnnouncements(page)).toEqual([]);
  });

  for (const pageSize of ['10', 'auto'] as const) {
    test(`loading the grid with page size ${pageSize} announces nothing`, async({ page }) => {
      await pager.goto({ pageSize });
      await settleAnnouncements(page);

      expect(await politeAnnouncements(page)).toEqual([]);

      await expectPageTurnAnnouncedOnce([]);
    });
  }

  test('a filter that keeps the page and the page count announces nothing', async({ page }) => {
    await pager.goto();
    await settleAnnouncements(page);

    // Drops one of the 100 rows by its Order ID: still 10 pages.
    const rows = await page.evaluate(() => {
      const { hot } = window as unknown as PagerWindow;
      const filters = hot.getPlugin('filters');

      filters.addCondition(7, 'neq', ['01-2331942']);
      filters.filter();

      return hot.countRows();
    });

    expect(rows).toBe(99);
    expect(await pager.paginationData()).toMatchObject({ currentPage: 1, totalPages: 10 });

    await settleAnnouncements(page);
    expect(await politeAnnouncements(page)).toEqual([]);

    await expectPageTurnAnnouncedOnce([]);
  });

  test('a filter that changes the page count announces the new count once', async({ page }) => {
    await pager.goto();
    await settleAnnouncements(page);

    await page.evaluate(() => {
      const { hot } = window as unknown as PagerWindow;
      const filters = hot.getPlugin('filters');

      filters.addCondition(0, 'contains', ['a']);
      filters.filter();
    });

    const { totalPages } = await pager.paginationData();

    expect(totalPages).toBeLessThan(10);

    await settleAnnouncements(page);
    expect(await politeAnnouncements(page)).toEqual([`Page 1 of ${totalPages}`]);
  });

  test('an edit with the auto page size announces nothing', async({ page }) => {
    await pager.goto({ pageSize: 'auto' });
    await settleAnnouncements(page);

    const before = await pager.paginationData();

    await page.evaluate(() => (window as unknown as PagerWindow).hot.selectCell(0, 4));
    await page.keyboard.type('173');
    await page.keyboard.press('Enter');

    await expect.poll(() => page.evaluate(() => (window as unknown as PagerWindow).hot.getDataAtCell(0, 4))).toBe(173);
    expect(await pager.paginationData()).toMatchObject({
      currentPage: before.currentPage,
      totalPages: before.totalPages,
    });

    await settleAnnouncements(page);
    expect(await politeAnnouncements(page)).toEqual([]);

    await expectPageTurnAnnouncedOnce([]);
  });

  test('a settings update that re-sends the same pagination options announces nothing', async({ page }) => {
    await pager.goto();
    await settleAnnouncements(page);

    // The plugin is rebuilt with the options it already had: a hand-written update, or a wrapper prop rebuilt
    // on each render.
    await page.evaluate(() => {
      const { hot } = window as unknown as PagerWindow;

      hot.updateSettings({ pagination: { ...hot.getSettings().pagination } });
    });

    await settleAnnouncements(page);
    expect(await politeAnnouncements(page)).toEqual([]);

    await expectPageTurnAnnouncedOnce([]);
  });
  test('a page size changed through the settings announces the new count once', async({ page }) => {
    await pager.goto();
    await settleAnnouncements(page);

    // What a React app does when its `pageSize` prop changes: the plugin is rebuilt with the new options.
    await page.evaluate(() => {
      const { hot } = window as unknown as PagerWindow;

      hot.updateSettings({ pagination: { ...hot.getSettings().pagination, pageSize: 20 } });
    });

    expect(await pager.paginationData()).toMatchObject({ currentPage: 1, totalPages: 5 });

    await settleAnnouncements(page);
    expect(await politeAnnouncements(page)).toEqual(['Page 1 of 5']);
  });

  test('turning the plugin off and on again announces nothing', async({ page }) => {
    await pager.goto();
    await settleAnnouncements(page);

    await page.evaluate(() => {
      const { hot } = window as unknown as PagerWindow;
      const settings = hot.getSettings().pagination;

      hot.updateSettings({ pagination: false });
      hot.updateSettings({ pagination: { ...settings } });
    });

    await settleAnnouncements(page);
    expect(await politeAnnouncements(page)).toEqual([]);

    await expectPageTurnAnnouncedOnce([]);
  });

  test('a language change announces nothing', async({ page }) => {
    // The RTL fixture loads the ar-AR pack and starts in it.
    await pager.goto({ dir: 'rtl' });
    await settleAnnouncements(page);

    await page.evaluate(() => (window as unknown as PagerWindow).hot.updateSettings({ language: 'en-US' }));
    await expect(pager.navigationLabel).toHaveText('Page 1 of 10');

    await settleAnnouncements(page);
    expect(await politeAnnouncements(page)).toEqual([]);

    await expectPageTurnAnnouncedOnce([]);
  });

  test('a grid built with the auto page size and an initial sort announces nothing', async({ page }) => {
    await pager.goto();
    await settleAnnouncements(page);

    // The initial sort updates the row index cache before the grid has drawn, so the pages are computed
    // once against a viewport that was never measured, and again on the first render.
    await page.evaluate(() => {
      const win = window as unknown as PagerWindow;
      const container = document.querySelector('[data-testid="grid"]')!;
      const data = win.hot.getSourceData();

      win.hot.destroy();
      win.hot = new win.Handsontable(container, {
        data,
        height: 450,
        autoRowSize: true,
        columnSorting: { initialConfig: { column: 1, sortOrder: 'desc' } },
        pagination: { pageSize: 'auto' },
        licenseKey: win.htTestLicenseKey,
      });
    });
    await expect(pager.navigationLabel).toBeVisible();

    await settleAnnouncements(page);
    expect(await politeAnnouncements(page)).toEqual([]);

    await expectPageTurnAnnouncedOnce([]);
  });

  test('a grid built hidden with the auto page size announces nothing when it is shown', async({ page }) => {
    await pager.goto();
    await settleAnnouncements(page);

    // A grid in a closed tab or a collapsed panel: nothing is measured until it is shown, and the renders
    // after the show measure the rows and count the pages again.
    await page.evaluate(() => {
      const win = window as unknown as PagerWindow;
      const container = document.querySelector<HTMLElement>('[data-testid="grid"]')!;
      const data = win.hot.getSourceData();

      win.hot.destroy();
      container.style.display = 'none';
      win.hot = new win.Handsontable(container, {
        data,
        height: 450,
        autoRowSize: true,
        pagination: { pageSize: 'auto' },
        licenseKey: win.htTestLicenseKey,
      });
    });
    await settleAnnouncements(page);

    await page.evaluate(() => {
      const win = window as unknown as PagerWindow;

      document.querySelector<HTMLElement>('[data-testid="grid"]')!.style.display = '';
      win.hot.refreshDimensions();
    });
    await expect(pager.navigationLabel).toBeVisible();

    await settleAnnouncements(page);
    expect(await politeAnnouncements(page)).toEqual([]);

    await expectPageTurnAnnouncedOnce([]);
  });

  /**
   * Expects exactly one announcement, of the page and the count the pager shows now, which must differ from
   * the count before the change.
   *
   * @param {number} countBefore The page count before the change.
   */
  async function expectNewCountAnnouncedOnce(countBefore: number): Promise<void> {
    await settleAnnouncements(pager.page);

    const { currentPage, totalPages } = await pager.paginationData();

    expect(totalPages).not.toBe(countBefore);
    expect(await politeAnnouncements(pager.page)).toEqual([`Page ${currentPage} of ${totalPages}`]);
  }

  test('a height change with the auto page size announces the new count once', async({ page }) => {
    await pager.goto({ pageSize: 'auto' });
    await settleAnnouncements(page);

    const { totalPages } = await pager.paginationData();

    await page.evaluate(() => (window as unknown as PagerWindow).hot.updateSettings({ height: 250 }));

    await expectNewCountAnnouncedOnce(totalPages);
  });

  test('a window resize with the auto page size announces the new count once', async({ page }) => {
    await pager.goto({ pageSize: 'auto', size: 'window' });
    await settleAnnouncements(page);

    const { totalPages } = await pager.paginationData();
    const viewport = page.viewportSize();

    await page.setViewportSize({ width: viewport!.width, height: 300 });
    // The resize re-pages on its own, after the event.
    await expect.poll(async() => {
      await settleAnnouncements(page);

      return (await pager.paginationData()).totalPages;
    }).toBeGreaterThan(totalPages);

    await expectNewCountAnnouncedOnce(totalPages);
  });

  test('an edit that makes rows taller with the auto page size announces the new count once', async({ page }) => {
    await pager.goto({ pageSize: 'auto' });
    await settleAnnouncements(page);

    const { totalPages } = await pager.paginationData();

    // Text that wraps in the 160 px first column, on every row of the first page.
    await page.evaluate(() => {
      const { hot } = window as unknown as PagerWindow;
      const text = 'A company name long enough to wrap over several lines of the column';

      hot.setDataAtCell(Array.from({ length: 20 }, (_, row) => [row, 0, text]));
    });

    await expectNewCountAnnouncedOnce(totalPages);
  });

  test('a page size picked in the select announces the new count once', async({ page }) => {
    await pager.goto();
    await settleAnnouncements(page);

    await pager.choosePageSize('20');
    expect(await pager.paginationData()).toMatchObject({ currentPage: 1, totalPages: 5 });

    await settleAnnouncements(page);
    expect(await politeAnnouncements(page)).toEqual(['Page 1 of 5']);
  });

  test('the auto page size picked in the select announces the count once, after the render counts it',
    async({ page }) => {
      await pager.goto();
      await settleAnnouncements(page);

      // The pick counts the pages, and the render that follows counts them again against the rows it measured.
      await pager.choosePageSize('auto');
      await settleAnnouncements(page);

      const { currentPage, totalPages } = await pager.paginationData();

      expect(currentPage).toBe(1);
      expect(totalPages).not.toBe(10);
      expect(await politeAnnouncements(page)).toEqual([`Page 1 of ${totalPages}`]);
    });

  test('every pager button announces the page it turns to, once', async({ page }) => {
    await pager.goto();
    await settleAnnouncements(page);

    const turns = [['next', 2], ['last', 10], ['prev', 9], ['first', 1]] as const;

    for (const [name, expectedPage] of turns) {
      await pager.go(name, expectedPage);
      await settleAnnouncements(page);
    }

    expect(await politeAnnouncements(page)).toEqual([
      'Page 2 of 10',
      'Page 10 of 10',
      'Page 9 of 10',
      'Page 1 of 10',
    ]);
  });
});

test.describe('Pagination announcements with a DataProvider', { tag: THEMES_TAG }, () => {
  test.afterEach(async({ page }) => {
    await settleAnnouncements(page);
    expect(await assertiveAnnouncements(page)).toEqual([]);
  });

  test('loading announces nothing, and a page turn is announced once, not again when its rows arrive',
    async({ page, theme, bundle }) => {
      const grid = new DataProviderSheetsBarPage(page, theme, bundle);

      await recordAnnouncements(page);
      await grid.goto();
      await settleAnnouncements(page);

      expect(await politeAnnouncements(page)).toEqual([]);

      await grid.goToPage(2);
      await settleAnnouncements(page);
      await grid.release('ORD');
      await expect(grid.cell(0, 0)).toHaveText('ORD-06');
      await settleAnnouncements(page);

      expect(await politeAnnouncements(page)).toEqual(['Page 2 of 5']);
    });
  /**
   * The page messages in the log: a sheet switch also announces the sheet in the same region.
   *
   * @param {Page} page The page.
   * @returns {Promise<string[]>}
   */
  async function pageAnnouncements(page: Page): Promise<string[]> {
    return (await politeAnnouncements(page)).filter(message => message.startsWith('Page '));
  }

  test('a switch to a server sheet on the same page and page count announces no page', async({ page, theme, bundle }) => {
    const grid = new DataProviderSheetsBarPage(page, theme, bundle);

    await recordAnnouncements(page);
    await grid.goto();
    await settleAnnouncements(page);

    // Orders and Customers both hold 25 rows in pages of 5.
    await grid.clickTab(2);
    await settleAnnouncements(page);
    await grid.release('CUS');
    await expect(grid.cell(0, 0)).toHaveText('CUS-01');
    await settleAnnouncements(page);

    expect(await pageAnnouncements(page)).toEqual([]);

    await grid.goToPage(2);
    await settleAnnouncements(page);
    expect(await pageAnnouncements(page)).toEqual(['Page 2 of 5']);
  });

  test('a switch to a server sheet that shows another page announces it once, when its rows arrive',
    async({ page, theme, bundle }) => {
      const grid = new DataProviderSheetsBarPage(page, theme, bundle);

      await recordAnnouncements(page);
      await grid.goto();
      await grid.goToPage(2);
      await grid.release('ORD');
      await expect(grid.cell(0, 0)).toHaveText('ORD-06');
      await settleAnnouncements(page);

      expect(await pageAnnouncements(page)).toEqual(['Page 2 of 5']);

      await grid.clickTab(2);
      await settleAnnouncements(page);
      expect(await pageAnnouncements(page)).toEqual(['Page 2 of 5']);

      await grid.release('CUS');
      await expect(grid.cell(0, 0)).toHaveText('CUS-01');
      await settleAnnouncements(page);

      expect(await pageAnnouncements(page)).toEqual(['Page 2 of 5', 'Page 1 of 5']);
    });
});
