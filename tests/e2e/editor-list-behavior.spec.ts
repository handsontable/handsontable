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

  test.describe('a list trimmed to the room around its cell', () => {
    const FIFTEEN = Array.from({ length: 15 }, (_, index) => `Choice ${index + 1}`);
    const SHORT_VIEWPORT = { width: 1280, height: 400 };
    // Data rows above the edited one push its cell down, so the room below it is smaller than the list.
    const DATA = [[''], [''], [''], [''], ['Choice 12'], ['']];

    test('dropdown: the current option stays inside the list box after the trim', async({ page }) => {
      await page.setViewportSize(SHORT_VIEWPORT);
      await grid.buildGrid({ data: DATA, columns: [{ type: 'dropdown', source: FIFTEEN, visibleRows: 10 }] });
      await grid.openEditorOf(4, 0);
      await expect(grid.openPopup).toBeVisible();

      // The precondition: the room trimmed the list below the 10 rows it wants (about 290px).
      expect(await grid.popupHeight()).toBeLessThan(250);
      await expect.poll(() => grid.activeOptionInsideList()).toEqual({ named: true, inside: true });
    });

    test('a press on the popup itself does not move the focus away from the field', async() => {
      await grid.buildGrid({ columns: [{ type: 'autocomplete', source: FEW_CHOICES }] });
      await grid.openListOf(0, 0, FEW_CHOICES.length);

      expect(await grid.popupMousedownIsPrevented()).toBe(true);
    });

    test('the popup border is no place to lose the focus: a press on it keeps the keys in the field', async({ page }) => {
      await grid.buildGrid({ columns: [{ type: 'autocomplete', source: FEW_CHOICES }] });
      await grid.openListOf(0, 0, FEW_CHOICES.length);

      // A theme without a border on the popup leaves no strip to press beside the list.
      if (!await grid.popupHasBorder()) {
        return;
      }

      expect(await grid.pressPopupBorder(), 'the pressed point belongs to the popup element').toBe(true);
      expect(await grid.fieldHasFocus()).toBe(true);
      await page.mouse.up();

      await page.keyboard.type('b');
      await expect(grid.field).toHaveValue('b');
      await expect(grid.openPopup).toBeVisible();
    });

    test('the list takes the scrollbar colors of the theme variables', async() => {
      await grid.buildGrid({ columns: [{ type: 'dropdown', source: CHOICES }] });
      await grid.openEditorOf(0, 0);
      await expect(grid.openPopup).toBeVisible();
      await grid.setScrollbarVariables('rgb(1, 2, 3)', 'rgb(4, 5, 6)');

      expect(await grid.listScrollbarColor()).toBe('rgb(1, 2, 3) rgb(4, 5, 6)');
    });

    test('a list longer than the room draws no more rows than the room holds', async({ page }) => {
      const TEN_THOUSAND = Array.from({ length: 10000 }, (_, index) => `Item ${String(index).padStart(5, '0')}`);

      await grid.buildGrid({
        columns: [{ type: 'autocomplete', source: TEN_THOUSAND, visibleRows: 20000, filter: false }],
      });
      await grid.openEditorOf(0, 0);
      await expect(grid.openPopup).toBeVisible();
      await grid.countAddedOptions();

      await page.keyboard.type('I');

      // The query is answered once the typed phrase is marked in the options.
      await expect(grid.listbox.locator('strong.ht-listbox__match').first()).toBeVisible();
      expect(await grid.options.count()).toBeLessThan(100);
      expect(await grid.addedOptionCount()).toBeLessThan(100);
    });

    test('a short list the room trims is windowed, so it carries its size and position', async({ page }) => {
      await page.setViewportSize(SHORT_VIEWPORT);
      await grid.buildGrid({
        data: DATA,
        columns: [{ type: 'dropdown', source: FIFTEEN, visibleRows: 20 }],
      });
      await grid.openEditorOf(5, 0);
      await expect(grid.openPopup).toBeVisible();

      // The precondition: the 15 choices fit the 20 rows the setting allows, and the room cut them short.
      expect(await grid.options.count()).toBeLessThan(FIFTEEN.length);
      await expect.poll(() => grid.firstOptionPlace()).toEqual({ setSize: '15', position: '1' });
    });

    test('a short list that fits the room carries neither size nor position', async() => {
      await grid.buildGrid({ columns: [{ type: 'dropdown', source: FIFTEEN, visibleRows: 20 }] });
      await grid.openListOf(0, 0, FIFTEEN.length);

      expect(await grid.firstOptionPlace()).toEqual({ setSize: null, position: null });
    });
  });

  test.describe('the field names the current option after the list opened', () => {
    test('the reference is absent in the task that expanded the field, and arrives later', async() => {
      await grid.buildGrid({
        data: [['beta'], ['']],
        columns: [{ type: 'dropdown', source: FEW_CHOICES }],
      });
      // The first open builds the field and lets its own delayed reference arrive, so the observer
      // below sees nothing of it.
      await grid.openEditorOf(0, 0);
      await expect.poll(() => grid.fieldReferences()).toMatchObject({ named: true });
      await grid.page.keyboard.press('Escape');
      await expect(grid.holder).toHaveCount(0);
      await grid.watchActiveReferenceAtOpen();

      await grid.openEditorOf(0, 0);
      await expect.poll(() => grid.activeReferenceAtOpen()).not.toBeNull();

      // The current option exists at the open, so the absence is the delay and not a missing option.
      expect(await grid.activeReferenceAtOpen()).toEqual({ described: false, hasCurrentOption: true });
      await expect.poll(() => grid.fieldReferences()).toMatchObject({ named: true, namesOpenActiveOption: true });
    });
  });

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
