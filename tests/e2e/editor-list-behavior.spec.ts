import { test, expect, THEMES_TAG } from '../fixtures/test';
import { EditorListBehaviorPage } from '../fixtures/pages/EditorListBehaviorPage';

const LIST_EDITORS = ['autocomplete', 'dropdown'] as const;
const CHOICES = Array.from({ length: 40 }, (_, index) => `Choice ${String(index + 1).padStart(2, '0')}`);
const FEW_CHOICES = ['alpha', 'beta', 'gamma'];
const TALL_PAGE_PX = 4000;
const WHEEL_STEP = 300;

/**
 * How the `autocomplete` and `dropdown` lists behave once they hold more options than they draw at a
 * time: the list scrolls to the current option with or without ARIA, a wheel over it never moves the page,
 * a click on markup inside a choice resolves to the choice, and two editor classes share one document.
 */
test.describe('editor list behavior', { tag: THEMES_TAG }, () => {
  let grid: EditorListBehaviorPage;
  let pageErrors: string[];

  test.beforeEach(async({ page, theme, bundle }) => {
    pageErrors = [];
    page.on('pageerror', error => pageErrors.push(error.message));
    grid = new EditorListBehaviorPage(page, theme, bundle);
    await grid.goto();
  });

  test.afterEach(() => {
    expect(pageErrors).toEqual([]);
  });

  for (const ariaTags of [false, true]) {
    const suffix = ariaTags ? ' (control: ariaTags on)' : ' (ariaTags: false)';

    test.describe(`scrolling to the current option${suffix}`, () => {
      test('autocomplete: ArrowDown past the visible rows keeps the current option in the list box', async({ page }) => {
        await grid.buildGrid({ ariaTags, columns: [{ type: 'autocomplete', source: CHOICES }] });
        await grid.openEditorOf(0, 0);
        await expect(grid.openPopup).toBeVisible();
        await expect.poll(() => grid.listScrollState()).toMatchObject({ scrollTop: 0, activeLabel: null });

        for (let step = 0; step < 15; step++) {
          await page.keyboard.press('ArrowDown');
        }

        await expect.poll(() => grid.listScrollState()).toMatchObject({
          activeLabel: 'Choice 15',
          activeInView: true,
        });
        expect((await grid.listScrollState()).scrollTop).toBeGreaterThan(0);
      });

      test('dropdown: a cell holding a value far down the source opens with that option in view', async() => {
        await grid.buildGrid({
          ariaTags,
          data: [['Choice 30'], ['']],
          columns: [{ type: 'dropdown', source: CHOICES }],
        });
        await grid.openEditorOf(0, 0);
        await expect(grid.openPopup).toBeVisible();

        await expect.poll(() => grid.listScrollState()).toMatchObject({
          activeLabel: 'Choice 30',
          activeInView: true,
        });
        expect((await grid.listScrollState()).scrollTop).toBeGreaterThan(0);
      });
    });
  }

  test.describe('wheel over the list', () => {
    test.beforeEach(async() => {
      await grid.makePageTall(TALL_PAGE_PX);
    });

    test('a list that cannot scroll leaves the page where it is, and a wheel outside it scrolls the page', async() => {
      await grid.buildGrid({ columns: [{ type: 'dropdown', source: FEW_CHOICES }] });
      await grid.openListOf(0, 0, FEW_CHOICES.length);
      expect(await grid.pageScrollY()).toBe(0);

      await grid.wheelOver(grid.options.nth(1), WHEEL_STEP);
      await grid.settleFrames();

      expect(await grid.pageScrollY()).toBe(0);

      // The control: the same wheel off the list moves the page, so the read above can see a scroll.
      await grid.wheelOverPageBody(WHEEL_STEP);

      await expect.poll(() => grid.pageScrollY()).toBeGreaterThan(0);
    });

    test('a list that scrolls takes the wheel itself, and at its end still leaves the page alone', async() => {
      await grid.buildGrid({ columns: [{ type: 'dropdown', source: CHOICES }] });
      await grid.openEditorOf(0, 0);
      await expect(grid.openPopup).toBeVisible();
      expect((await grid.listScrollState()).scrollTop).toBe(0);

      await grid.wheelOver(grid.listbox, WHEEL_STEP);

      await expect.poll(async() => (await grid.listScrollState()).scrollTop).toBeGreaterThan(0);
      expect(await grid.pageScrollY()).toBe(0);

      // Turn the wheel until the list has nothing left to scroll, then once more.
      await expect(async() => {
        await grid.wheelOver(grid.listbox, WHEEL_STEP);
        expect(await grid.isListScrolledToEnd()).toBe(true);
      }).toPass();
      expect(await grid.pageScrollY()).toBe(0);

      await grid.wheelOver(grid.listbox, WHEEL_STEP);
      await grid.settleFrames();

      expect(await grid.pageScrollY()).toBe(0);
      expect(await grid.isListScrolledToEnd()).toBe(true);

      // The control: off the list the same wheel scrolls the page.
      await grid.wheelOverPageBody(WHEEL_STEP);

      await expect.poll(() => grid.pageScrollY()).toBeGreaterThan(0);
    });
  });

  test.describe('a choice drawn as HTML that holds an element with the option class', () => {
    const SOURCE = ['<b>A</b>', '<span class="ht-listbox__option">B</span>', 'C'];

    for (const type of LIST_EDITORS) {
      test(`${type}: a click on the inner element picks that choice, not the first`, async() => {
        await grid.buildGrid({ columns: [{ type, source: SOURCE, allowHtml: true }] });
        await grid.openListOf(0, 0, SOURCE.length);

        const inner = grid.options.nth(1).locator('span.ht-listbox__option');

        await expect(inner).toHaveCount(1);
        await inner.click();

        await expect(grid.holder).toHaveCount(0);
        expect(await grid.valueOf(0, 0)).toBe(SOURCE[1]);
      });
    }
  });

  test.describe('two editor classes in one grid', () => {
    const ORDERS = [
      { name: 'the extended class first', first: 0, second: 1 },
      { name: 'the stock editor first', first: 1, second: 0 },
    ];

    for (const { name, first, second } of ORDERS) {
      test(`share no element id, and the field names the open list (${name})`, async({ page }) => {
        await grid.buildGridWithExtendedEditor(FEW_CHOICES);

        await grid.openListOf(0, first, FEW_CHOICES.length);
        await page.keyboard.press('ArrowDown');
        await expect.poll(() => grid.fieldReferences()).toEqual({
          named: true, namesOpenActiveOption: true, controlsOpenList: true,
        });
        await page.keyboard.press('Escape');
        await expect(grid.holder).toHaveCount(0);

        await grid.openListOf(0, second, FEW_CHOICES.length);
        await page.keyboard.press('ArrowDown');

        await expect.poll(() => grid.fieldReferences()).toEqual({
          named: true, namesOpenActiveOption: true, controlsOpenList: true,
        });
        expect(await grid.duplicateIds()).toEqual([]);
        // Both editors keep their popup in the document, so the open one is not the only list there.
        await expect(grid.page.locator('ul.ht-listbox')).toHaveCount(2);
      });
    }
  });

  test.describe('an editor built by hand and never prepared', () => {
    test('raises no error when the grid scrolls, changes its theme or is destroyed', async() => {
      await grid.buildGrid({ columns: [{ type: 'autocomplete', source: FEW_CHOICES }] });

      const run = await grid.runGridHooksOnUnpreparedEditor();

      expect(run.built).toBe(true);
      // The hooks did run, so an empty error list is not a grid that never called the editor.
      expect(run.hooksRan).toEqual(['afterScrollVertically', 'afterSetTheme', 'afterDestroy']);
      expect(run.errors).toEqual([]);
    });
  });
});
