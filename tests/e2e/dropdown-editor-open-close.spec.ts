import { test, expect } from '../fixtures/test';
import { ListEditorGridPage } from '../fixtures/pages/ListEditorGridPage';
import { type UiHostWindow } from '../fixtures/pages/UiHostPage';

const CHOICES = ['yellow', 'red', 'orange', 'green', 'blue', 'gray', 'black',
  'white', 'purple', 'lime', 'olive', 'cyan'];

test.describe('dropdown editor: opening and closing', () => {
  let grid: ListEditorGridPage;
  let pageErrors: string[];

  test.beforeEach(async({ page, theme, bundle }) => {
    pageErrors = [];
    page.on('pageerror', error => pageErrors.push(error.message));

    grid = new ListEditorGridPage(page, theme, bundle);
    await grid.goto();
  });

  test.afterEach(() => {
    expect(pageErrors).toEqual([]);
  });

  test.describe('cell options', () => {
    for (const declaration of [{ type: 'dropdown' }, { editor: 'dropdown' }]) {
      test(`a cell declared with \`${JSON.stringify(declaration)}\` is strict and not filtered`, async() => {
        await grid.buildGrid({ ...declaration, source: CHOICES });
        await grid.selectCell(0, 0);

        await expect.poll(() => grid.cellMeta(0, 0, 'strict')).toBe(true);
        expect(await grid.cellMeta(0, 0, 'filter')).toBe(false);
      });
    }
  });

  test.describe('opening', () => {
    // The Enter that commits one cell and opens the next must not throw (the page errors fail the test).
    test('hitting Enter to open, commit and open the next cell throws no error', async({ page }) => {
      await grid.buildGrid({
        data: [[null], [null]],
        columns: [{ editor: 'dropdown', source: CHOICES }],
      });
      await grid.selectCell(0, 0);
      await page.keyboard.press('Enter');
      await expect.poll(() => grid.isEditorOpened()).toBe(true);

      await page.keyboard.press('Enter');
      await expect.poll(() => grid.isEditorOpened()).toBe(false);
      await expect.poll(() => grid.highlightedCell()).toEqual([1, 0]);

      await page.keyboard.press('Enter');
      await expect.poll(() => grid.isEditorOpened()).toBe(true);
      await grid.combobox().expectOpen();
    });

    test('opens on a value whose option lies outside the list\'s first drawn rows', async({ page }) => {
      const source = Array.from({ length: 50 }, (_, index) => `${index}`);

      await grid.buildGrid({
        data: [['49']],
        columns: [{ editor: 'dropdown', source }],
      });
      await grid.selectCell(0, 0);
      await page.keyboard.press('Enter');

      const list = grid.combobox();

      await list.expectOpen();
      // The list scrolls to the cell's own option, which the first drawn rows do not include.
      await expect.poll(() => list.highlightedOption()).toBe('49');
    });

    test('keeps the focus and the caret in the field after the list was scrolled', async({ page }) => {
      await grid.buildGrid({
        data: CHOICES.map(choice => [choice]),
        colWidths: 120,
        columns: [{ editor: 'dropdown', source: CHOICES, visibleRows: 3 }],
      });
      await grid.openEditor(0, 0);

      const list = grid.combobox();

      await list.expectOpen();
      await expect.poll(() => list.highlightedOption()).toBe('yellow');
      await expect(list.input).toHaveValue('yellow');
      // Opening puts the caret at the end.
      await expect(list.input).toHaveJSProperty('selectionStart', 'yellow'.length);

      // The list scrolls under the field and never takes the focus, so the caret stays where the user put it.
      // (The nested grid it replaced took the focus on a scroll, and the editor put the caret back at the end.)
      await page.keyboard.press('Home');
      await expect(list.input).toHaveJSProperty('selectionStart', 0);

      await list.scrollListBy(80);

      await expect(list.input).toBeFocused();
      await expect(list.input).toHaveJSProperty('selectionStart', 0);
      await page.keyboard.type('aa');
      await expect(list.input).toHaveValue('aayellow');
    });
  });

  test.describe('closing', () => {
    test('stays open while the grid scrolls a little', async() => {
      await grid.buildGrid({
        data: Array.from({ length: 100 }, () => [null, null, null]),
        width: 300,
        height: 200,
        columns: [{ type: 'dropdown', source: CHOICES }, {}, {}],
      });
      await grid.watchScrolls();
      await grid.openEditor(0, 0);

      const list = grid.combobox();

      await list.expectOpen();

      let scrolls = await grid.scrollsSeen();

      for (const deltaY of [1, 3]) {
        await grid.wheelOverCell(3, 2, deltaY);
        // The control: the grid did scroll, so the open list survived a scroll.
        await expect.poll(() => grid.scrollsSeen()).toBeGreaterThan(scrolls);
        scrolls = await grid.scrollsSeen();

        await list.expectOpen();
        expect(await grid.isEditorOpened()).toBe(true);
      }
    });

    test('does not save the typed text when a click on the table closes it', async({ page }) => {
      await grid.buildGrid({
        data: [[null, null, null], [null, null, null]],
        columns: [{ editor: 'dropdown', source: CHOICES }, {}, {}],
      });
      await grid.openEditor(0, 0);

      const list = grid.combobox();

      await list.expectOpen();
      await page.keyboard.type('ora');
      await expect(list.input).toHaveValue('ora');
      // The control: the list followed the typed text, so there was a value to save.
      await expect.poll(() => list.highlightedOption()).toBe('orange');

      await grid.cell(1, 2).click();

      await list.expectClosed();
      await expect.poll(() => grid.isEditorOpened()).toBe(false);
      expect(await grid.dataAtCell(0, 0)).toBeNull();
    });

    test('does not save the typed text when a click outside the table closes it', async({ page }) => {
      await grid.buildGridWith(async(choices) => {
        await (window as unknown as UiHostWindow).buildGrid({
          data: [[null]],
          columns: [{
            editor: 'dropdown',
            source(_query: string, process: (items: string[]) => void) {
              process(choices);
            },
          }],
        });
      }, CHOICES);
      await grid.openEditor(0, 0);

      const list = grid.combobox();

      await list.expectOpen();
      await page.keyboard.type('foo');
      await expect(list.input).toHaveValue('foo');

      await page.mouse.click(1000, 600);

      await list.expectClosed();
      await expect.poll(() => grid.isEditorOpened()).toBe(false);
      expect(await grid.dataAtCell(0, 0)).toBeNull();
    });
  });

  test('keeps the focus on the input and highlights nothing while the value is empty', async() => {
    await grid.buildGrid({
      columns: [{ type: 'dropdown', source: CHOICES }],
    });
    await grid.openEditor(0, 0);

    const list = grid.combobox();

    await list.expectOpen();
    // The list is drawn by a deferred query: read the highlight only once every choice is drawn.
    await expect.poll(async() => (await list.optionLabels()).slice(0, 3)).toEqual(CHOICES.slice(0, 3));
    expect(await list.highlightedOption()).toBeNull();
    await expect(list.input).toBeFocused();
  });

  test('closes the editor when the grid drops its theme', async() => {
    await grid.buildGrid({
      columns: [{ type: 'dropdown', source: CHOICES }],
    });
    await grid.openEditor(0, 0);

    const list = grid.combobox();

    await list.expectOpen();
    expect(await grid.isEditorOpened()).toBe(true);

    await grid.useNoTheme();

    await expect.poll(() => grid.isEditorOpened()).toBe(false);
    await list.expectClosed();
  });
});
