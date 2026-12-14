import { test, expect, THEMES_TAG } from '../fixtures/test';
import { ListEditorGridPage } from '../fixtures/pages/ListEditorGridPage';

/**
 * The editor list widens itself by the scrollbar width when it scrolls vertically, so the scrollbar does
 * not take room from the options and push them into a horizontal scroll. Playwright's headless Chromium
 * starts with `--hide-scrollbars`, which makes that width 0 and the compensation unobservable. This file
 * drops the flag, and each test first asserts that a scrollbar is drawn, so it cannot pass on a launch that
 * hides it.
 */
test.use({
  launchOptions: {
    ignoreDefaultArgs: ['--hide-scrollbars'],
  },
});

const CHOICES = Array.from({ length: 30 }, (_, index) => `Choice ${index + 1}`);

test.describe('editor list: room for its scrollbar', { tag: THEMES_TAG }, () => {
  let grid: ListEditorGridPage;

  test.beforeEach(async({ page, theme, bundle }) => {
    grid = new ListEditorGridPage(page, theme, bundle);
    await grid.goto();
  });

  for (const type of ['dropdown', 'autocomplete'] as const) {
    for (const trimDropdown of [true, false]) {
      test(`a \`${type}\` list with \`trimDropdown: ${trimDropdown}\` scrolls vertically and not horizontally`, async() => {
        await grid.buildGrid({
          colWidths: 120,
          columns: [{ type, source: CHOICES, visibleRows: 3, trimDropdown, filter: false }],
        });
        await grid.openEditor(0, 0);

        const list = grid.combobox();

        await list.expectOpen();
        // The precondition: the box draws a real scrollbar, whose width the list has to make room for.
        await expect.poll(() => list.listScrollbarWidth()).toBeGreaterThan(0);
        await expect.poll(async() => {
          const { scrollsVertically, scrollsHorizontally } = await list.listFit();

          return { scrollsVertically, scrollsHorizontally };
        }).toEqual({ scrollsVertically: true, scrollsHorizontally: false });
      });
    }
  }
});
