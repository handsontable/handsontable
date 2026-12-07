import { test, expect } from '../fixtures/test';
import { DropdownMenuPluginPage } from '../fixtures/pages/DropdownMenuPluginPage';

/**
 * A grid of `rows` by `cols` cells holding their spreadsheet names (`A1`, `B1`, ...).
 *
 * @param {number} rows The row count.
 * @param {number} cols The column count.
 * @returns {string[][]} The data.
 */
function spreadsheetData(rows: number, cols: number): string[][] {
  return Array.from({ length: rows }, (_, row) => Array.from(
    { length: cols },
    (__, col) => `${String.fromCharCode(65 + col)}${row + 1}`,
  ));
}

/**
 * The window of the plain host, as the in-page builders of this spec use it.
 */
type BuilderWindow = {
  buildGrid(settings: unknown): Promise<void>;
  Handsontable: {
    hooks: { add(name: string, callback: (...args: unknown[]) => void): void };
  };
  calls: unknown[][];
  enabled: boolean;
  hot: {
    getPlugin(name: string): { executeCommand(name: string): void, undo(): void, redo(): void };
    selectCell(r1: number, c1: number, r2: number, c2: number): void;
    getCellMeta(row: number, col: number): { className?: string };
    getSettings(): { rowHeaders: unknown };
  };
};

const DEFAULT_ITEMS = [
  'Insert column left',
  'Insert column right',
  'Remove column',
  'Clear column',
  'Read only',
  'Alignment',
];

test.describe('column menu', () => {
  let grid: DropdownMenuPluginPage;

  test.beforeEach(async({ page, theme, bundle }) => {
    grid = new DropdownMenuPluginPage(page, theme, bundle);
    await grid.goto();
  });

  test.describe('enabling and disabling the plugin', () => {
    test('disablePlugin() removes the header button', async() => {
      await grid.buildGrid({ dropdownMenu: true, colHeaders: true, height: 100 });

      await expect(grid.menuButton(0)).toHaveCount(1);

      await grid.setPluginEnabled(false);

      await expect(grid.menuButton(0)).toHaveCount(0);
      await grid.columnMenu().expectClosed();
    });

    test('enablePlugin() adds the header button', async() => {
      await grid.buildGrid({ dropdownMenu: false, colHeaders: true, height: 100 });

      await expect(grid.menuButton(0)).toHaveCount(0);
      expect(await grid.pluginEnabledStates()).toEqual([false]);

      await grid.setPluginEnabled(true);

      await expect(grid.menuButton(0)).toHaveCount(1);
    });

    test('a header button drawn before the plugin is turned off opens the menu only once it is on again', async() => {
      await grid.buildGrid({ dropdownMenu: true, colHeaders: true, height: 100 });
      await grid.setPluginEnabled(false, { render: false });

      await expect(grid.menuButton(0)).toHaveCount(1);

      await grid.menuButton(0).click();
      await grid.settleTwoFrames();

      await grid.columnMenu().expectClosed();

      await grid.setPluginEnabled(true, { render: false });
      await grid.menuButton(0).click();

      await grid.columnMenu().expectOpen();
    });

    test('updateSettings() turns on a menu the constructor turned off', async() => {
      await grid.buildGrid({ dropdownMenu: false, colHeaders: true, height: 100 });

      expect(await grid.pluginEnabledStates()).toEqual([false]);

      await grid.updateSettings({ dropdownMenu: true });

      expect(await grid.pluginEnabledStates()).toEqual([true]);
      await grid.columnMenu().expectClosed();
      await grid.openColumnMenu(0);
    });

    test('updateSettings() turns off a menu the constructor turned on', async() => {
      await grid.buildGrid({ dropdownMenu: true, colHeaders: true, height: 100 });

      expect(await grid.pluginEnabledStates()).toEqual([true]);

      await grid.updateSettings({ dropdownMenu: false });

      expect(await grid.pluginEnabledStates()).toEqual([false]);
      await expect(grid.menuButton(0)).toHaveCount(0);
    });

    test('updateSettings() turns the plugin on and off in one grid only', async() => {
      await grid.buildGrid({ dropdownMenu: false, height: 100 });
      await grid.buildSecondGrid({ dropdownMenu: true, height: 100 });

      expect(await grid.pluginEnabledStates()).toEqual([false, true]);

      await grid.updateSettings({ dropdownMenu: true });
      await grid.updateSettings({ dropdownMenu: false }, true);

      expect(await grid.pluginEnabledStates()).toEqual([true, false]);
    });
  });

  test.describe('opening and closing', () => {
    test('opens on a click on the header button', async() => {
      await grid.buildGrid({ dropdownMenu: true, colHeaders: true, height: 100 });

      await grid.columnMenu().expectClosed();
      await grid.openColumnMenu(0);
    });

    test('opens with the focus on the menu and no item highlighted', async() => {
      await grid.buildGrid({ dropdownMenu: true, colHeaders: true, height: 100 });

      const menu = await grid.openColumnMenu(0);

      await expect.poll(() => menu.hasFocus()).toBe(true);
      expect(await menu.highlightedItem()).toBeNull();
    });

    test('renders in the uiContainer element', async() => {
      await grid.buildGridWith(async() => {
        const uiContainer = document.createElement('div');

        uiContainer.setAttribute('data-testid', 'custom-ui-container');
        document.body.appendChild(uiContainer);

        await (window as unknown as BuilderWindow).buildGrid({
          colHeaders: true,
          dropdownMenu: { uiContainer },
        });
      });

      await grid.menuButton(0).click();
      await grid.columnMenuIn('custom-ui-container').expectOpen();
    });

    test('opens in a grid with no rows', async() => {
      await grid.buildGridWithHeadersOnly({
        data: [],
        colHeaders: ['Year', 'Kia'],
        columns: [{ data: 0 }, { data: 1 }],
        dropdownMenu: true,
        height: 100,
      });

      await grid.columnMenu().expectClosed();
      await grid.openColumnMenu(0);
    });

    test('closes on a click outside the menu', async({ page }) => {
      await grid.buildGrid({ dropdownMenu: true, colHeaders: true, height: 100 });
      await grid.openColumnMenu(0);

      await page.mouse.click(1000, 650);

      await grid.columnMenu().expectClosed();
    });

    test('closes when the grid is destroyed', async({ page }) => {
      await grid.buildGrid({ dropdownMenu: true, colHeaders: true, height: 100 });
      await grid.openColumnMenu(0);

      await page.evaluate(() => (window as unknown as { hot: { destroy(): void } }).hot.destroy());

      await grid.columnMenu().expectClosed();
    });

    test('a click on the button of a partly shown column does not scroll the grid', async() => {
      await grid.buildGrid({
        data: spreadsheetData(10, 20),
        width: 300,
        height: 300,
        colWidths: 100,
        colHeaders: true,
        rowHeaders: true,
        dropdownMenu: true,
      });
      await grid.scrollToColumn(8);

      const scrolled = await grid.inlineScrollPosition();

      expect(scrolled).toBe(650);

      await grid.openColumnMenu(6);

      expect(await grid.inlineScrollPosition()).toBe(scrolled);
    });
  });

  test.describe('the pointer and the keyboard', () => {
    test('ArrowDown continues from the item under the pointer', async({ page }) => {
      await grid.buildGrid({ data: spreadsheetData(4, 4), colHeaders: true, dropdownMenu: true, height: 400 });

      const menu = await grid.openColumnMenu(1);

      await menu.item('Remove column').hover();
      await grid.settleTwoFrames();

      expect(await menu.highlightedItem()).toBeNull();

      await page.keyboard.press('ArrowDown');

      await expect.poll(() => menu.highlightedItem()).toBe('Clear column');
    });
  });

  test.describe('default items', () => {
    test('lists the default items and separators', async() => {
      await grid.buildGrid({ dropdownMenu: true, colHeaders: true, comments: true, height: 100 });

      const menu = await grid.openColumnMenu(0);

      expect(await menu.itemLabels()).toEqual(DEFAULT_ITEMS);
      expect(await menu.separatorCount()).toBe(4);
    });

    test('lists only the items the setting names', async() => {
      await grid.buildGrid({ data: spreadsheetData(4, 4), dropdownMenu: ['clear_column'], colHeaders: true, height: 100 });

      const menu = await grid.openColumnMenu(1);

      expect(await menu.itemLabels()).toEqual(['Clear column']);
      expect(await menu.separatorCount()).toBe(0);
    });

    for (const { label, col, expected } of [
      { label: 'Insert column left', col: 2, expected: [2, 1, 'ContextMenu.columnLeft'] },
      { label: 'Insert column right', col: 2, expected: [3, 1, 'ContextMenu.columnRight'] },
    ]) {
      test(`"${label}" inserts a column`, async() => {
        await grid.buildGridWith(async(data) => {
          const win = window as unknown as BuilderWindow;

          win.calls = [];
          await win.buildGrid({
            data,
            dropdownMenu: true,
            colHeaders: true,
            width: 400,
            height: 400,
            afterCreateCol(...args: unknown[]) {
              win.calls.push(args);
            },
          });
        }, spreadsheetData(4, 4));

        expect(await grid.countCols()).toBe(4);

        const menu = await grid.openColumnMenu(col);

        await menu.clickItem(label);

        await expect.poll(() => grid.countCols()).toBe(5);
        expect(await grid.page.evaluate(() => (window as unknown as BuilderWindow).calls)).toEqual([expected]);
      });
    }

    test('"Remove column" removes the column', async() => {
      await grid.buildGrid({ data: spreadsheetData(4, 4), dropdownMenu: true, colHeaders: true, height: 100 });

      const menu = await grid.openColumnMenu(1);

      await menu.clickItem('Remove column');

      await expect.poll(() => grid.countCols()).toBe(3);
      expect(await grid.dataAtCol(1)).toEqual(['C1', 'C2', 'C3', 'C4']);
    });

    test('"Clear column" empties the column and nothing else', async() => {
      await grid.buildGrid({ data: spreadsheetData(4, 4), dropdownMenu: true, colHeaders: true, height: 100 });

      const menu = await grid.openColumnMenu(1);

      await menu.clickItem('Clear column');

      await expect.poll(() => grid.dataAtCol(1)).toEqual([null, null, null, null]);
      expect(await grid.dataAtCol(0)).toEqual(['A1', 'A2', 'A3', 'A4']);
      expect(await grid.dataAtCol(2)).toEqual(['C1', 'C2', 'C3', 'C4']);
      expect(await grid.dataAtCol(3)).toEqual(['D1', 'D2', 'D3', 'D4']);
    });

    test('picking an alignment again keeps the other class names apart', async() => {
      await grid.buildGrid({
        data: spreadsheetData(4, 4),
        dropdownMenu: true,
        colHeaders: true,
        height: 100,
        cell: [{ row: 0, col: 0, className: 'class_name' }],
      });

      for (const option of ['Right', 'Middle']) {
        const menu = await grid.openColumnMenu(0);
        const submenu = await menu.hoverItem('Alignment');

        await submenu.clickItem(option);
        await menu.expectClosed();
      }

      await expect.poll(() => grid.cellClassNames([[0, 0]])).toEqual(['class_name htRight htMiddle']);

      const menu = await grid.openColumnMenu(0);
      const submenu = await menu.hoverItem('Alignment');

      await submenu.clickItem('Justify');

      await expect.poll(() => grid.cellClassNames([[0, 0]])).toEqual(['class_name htMiddle htJustify']);
      await expect(grid.cell(0, 0)).toHaveClass(/(?=.*\bclass_name\b)(?=.*\bhtMiddle\b)(?=.*\bhtJustify\b)/);
    });
  });

  test.describe('custom items', () => {
    test('runs the callback of the clicked item only', async() => {
      await grid.buildGridWith(async() => {
        const win = window as unknown as BuilderWindow;

        win.calls = [];
        await win.buildGrid({
          colHeaders: true,
          height: 100,
          dropdownMenu: {
            items: {
              cust1: { name: 'CustomItem1', callback: () => win.calls.push(['cust1']) },
              cust2: { name: 'CustomItem2', callback: () => win.calls.push(['cust2']) },
            },
          },
        });
      });

      let menu = await grid.openColumnMenu(0);

      expect(await menu.itemLabels()).toEqual(['CustomItem1', 'CustomItem2']);
      expect(await menu.separatorCount()).toBe(0);

      await menu.clickItem('CustomItem1');
      await menu.expectClosed();

      expect(await grid.page.evaluate(() => (window as unknown as BuilderWindow).calls)).toEqual([['cust1']]);

      menu = await grid.openColumnMenu(1);
      await menu.clickItem('CustomItem2');
      await menu.expectClosed();

      expect(await grid.page.evaluate(() => (window as unknown as BuilderWindow).calls)).toEqual([['cust1'], ['cust2']]);
    });

    test('reads a name function each time the menu opens', async() => {
      await grid.buildGridWith(async() => {
        const win = window as unknown as BuilderWindow;

        win.enabled = false;
        await win.buildGrid({
          colHeaders: true,
          height: 100,
          dropdownMenu: {
            items: {
              cust1: {
                name: () => (win.enabled ? 'Disable my custom option' : 'Enable my custom option'),
                callback() {
                  win.enabled = true;
                },
              },
            },
          },
        });
      });

      let menu = await grid.openColumnMenu(0);

      expect(await menu.itemLabels()).toEqual(['Enable my custom option']);

      await menu.clickItem('Enable my custom option');
      await menu.expectClosed();

      menu = await grid.openColumnMenu(1);

      expect(await menu.itemLabels()).toEqual(['Disable my custom option']);
    });

    test('runs a callback set for all items', async() => {
      await grid.buildGridWith(async() => {
        const win = window as unknown as BuilderWindow;

        win.calls = [];
        await win.buildGrid({
          colHeaders: true,
          height: 100,
          dropdownMenu: {
            callback: (key: unknown) => win.calls.push([key]),
            items: {
              cust1: { name: 'CustomItem1' },
              cust2: { name: 'CustomItem2' },
            },
          },
        });
      });

      let menu = await grid.openColumnMenu(0);

      await menu.clickItem('CustomItem1');
      await menu.expectClosed();

      menu = await grid.openColumnMenu(1);
      await menu.clickItem('CustomItem2');
      await menu.expectClosed();

      expect(await grid.page.evaluate(() => (window as unknown as BuilderWindow).calls)).toEqual([['cust1'], ['cust2']]);
    });

    test('overrides the options of a default item', async() => {
      await grid.buildGridWith(async() => {
        const win = window as unknown as BuilderWindow;

        win.calls = [];
        await win.buildGrid({
          colHeaders: true,
          height: 100,
          dropdownMenu: {
            items: {
              remove_col: { callback: (key: unknown) => win.calls.push([key]) },
              column_clear: { name: 'CLEAR' },
            },
          },
        });
      });

      const menu = await grid.openColumnMenu(0);

      expect(await menu.itemLabels()).toEqual(['Remove column', 'CLEAR']);
      expect(await menu.separatorCount()).toBe(0);

      await menu.clickItem('Remove column');
      await menu.expectClosed();

      expect(await grid.page.evaluate(() => (window as unknown as BuilderWindow).calls)).toEqual([['remove_col']]);
    });

    test('passes the item key to its callback', async() => {
      await grid.buildGridWith(async() => {
        const win = window as unknown as BuilderWindow;

        win.calls = [];
        await win.buildGrid({
          colHeaders: true,
          height: 100,
          dropdownMenu: {
            items: {
              customItemKey: { name: 'Custom item', callback: (key: unknown) => win.calls.push([key]) },
            },
          },
        });
      });

      const menu = await grid.openColumnMenu(0);

      await menu.clickItem('Custom item');
      await menu.expectClosed();

      expect(await grid.page.evaluate(() => (window as unknown as BuilderWindow).calls)).toEqual([['customItemKey']]);
    });
  });

  test.describe('hooks', () => {
    test('afterDropdownMenuDefaultOptions can add an item', async() => {
      await grid.buildGridWith(async() => {
        const win = window as unknown as BuilderWindow;

        win.calls = [];
        win.Handsontable.hooks.add('afterDropdownMenuDefaultOptions', (options: unknown) => {
          const { items } = options as { items: Record<string, unknown> };

          win.calls.push([typeof items]);
          items.cust1 = { name: 'My custom item', callback() {} };
        });
        await win.buildGrid({ dropdownMenu: true, colHeaders: true, height: 100 });
      });

      const menu = await grid.openColumnMenu(0);

      expect(await menu.itemLabels()).toContain('My custom item');
      expect(await grid.page.evaluate(() => (window as unknown as BuilderWindow).calls)).toContainEqual(['object']);

      await menu.clickItem('My custom item');
      await menu.expectClosed();
    });

    test('beforeDropdownMenuSetItems can add an item the setting leaves out', async() => {
      await grid.buildGridWith(async() => {
        const win = window as unknown as BuilderWindow;

        win.Handsontable.hooks.add('beforeDropdownMenuSetItems', (items: unknown) => {
          (items as object[]).push({ key: 'test', name: 'Test' });
        });
        await win.buildGrid({ colHeaders: true, dropdownMenu: ['make_read_only'], height: 100 });
      });

      const menu = await grid.openColumnMenu(0);

      expect(await menu.itemLabels()).toEqual(['Read only', 'Test']);
    });

    test('beforeDropdownMenuSetItems gets the items the setting names', async() => {
      await grid.buildGridWith(async() => {
        const win = window as unknown as BuilderWindow;

        win.calls = [];
        win.Handsontable.hooks.add('beforeDropdownMenuSetItems', (items: unknown) => {
          win.calls.push((items as { key: string }[]).map(item => item.key));
        });
        await win.buildGrid({ colHeaders: true, dropdownMenu: ['make_read_only', 'col_left'], height: 100 });
      });

      await grid.openColumnMenu(0);

      const calls = await grid.page.evaluate(() => (window as unknown as BuilderWindow).calls);

      expect(calls.at(-1)).toEqual(['make_read_only', 'col_left']);
    });
  });

  test.describe('updateSettings() called from beforeDropdownMenuShow', () => {
    test('opens the menu without an error', async({ page }) => {
      const errors: string[] = [];

      page.on('pageerror', error => errors.push(error.message));

      await grid.buildGridWith(async(data) => {
        await (window as unknown as BuilderWindow).buildGrid({
          data,
          colHeaders: true,
          dropdownMenu: true,
          height: 200,
          beforeDropdownMenuShow(this: { updateSettings(s: unknown): void }) {
            this.updateSettings({ dropdownMenu: ['row_above'] });
          },
        });
      }, spreadsheetData(5, 5));

      await grid.openColumnMenu(0);

      expect(errors).toEqual([]);
    });

    test('shows the updated items on the same open', async() => {
      await grid.buildGridWith(async(data) => {
        await (window as unknown as BuilderWindow).buildGrid({
          data,
          colHeaders: true,
          dropdownMenu: true,
          height: 200,
          beforeDropdownMenuShow(this: { updateSettings(s: unknown): void }) {
            this.updateSettings({ dropdownMenu: ['row_above'] });
          },
        });
      }, spreadsheetData(5, 5));

      const menu = await grid.openColumnMenu(0);

      expect(await menu.itemLabels()).toEqual(['Insert row above']);
    });

    test('applies other settings the hook changes at once', async({ page }) => {
      await grid.buildGridWith(async(data) => {
        await (window as unknown as BuilderWindow).buildGrid({
          data,
          colHeaders: true,
          rowHeaders: true,
          dropdownMenu: true,
          height: 200,
          beforeDropdownMenuShow(this: { updateSettings(s: unknown): void }) {
            this.updateSettings({ rowHeaders: false });
          },
        });
      }, spreadsheetData(5, 5));

      await grid.openColumnMenu(0);

      expect(await page.evaluate(() => (window as unknown as BuilderWindow).hot.getSettings().rowHeaders)).toBe(false);
    });
  });

  test.describe('alignment commands and undo', () => {
    /**
     * Applies four alignments through `executeCommand()`, the way the menu does, without opening it.
     *
     * @param {import('@playwright/test').Page} page The page.
     */
    async function alignFourRanges(page: DropdownMenuPluginPage['page']): Promise<void> {
      await page.evaluate(() => {
        const { hot } = window as unknown as BuilderWindow;
        const plugin = hot.getPlugin('dropdownMenu');

        hot.selectCell(0, 0, 2, 8);
        plugin.executeCommand('alignment:center');
        hot.selectCell(6, 0, 8, 8);
        plugin.executeCommand('alignment:right');
        hot.selectCell(0, 0, 8, 2);
        plugin.executeCommand('alignment:middle');
        hot.selectCell(0, 6, 8, 8);
        plugin.executeCommand('alignment:bottom');
      });
    }

    test('undo reverts each alignment step', async({ page }) => {
      await grid.buildGrid({ data: spreadsheetData(9, 9), dropdownMenu: true });
      await alignFourRanges(page);

      expect(await grid.cellClassNames([[0, 0], [0, 7], [5, 1], [5, 7], [7, 1], [7, 5], [7, 7]])).toEqual([
        'htCenter htMiddle', 'htCenter htBottom', 'htMiddle', 'htBottom', 'htRight htMiddle', 'htRight', 'htRight htBottom',
      ]);

      await page.evaluate(() => (window as unknown as BuilderWindow).hot.getPlugin('undoRedo').undo());

      expect(await grid.cellClassNames([[0, 7], [5, 7], [7, 7]])).toEqual(['htCenter', undefined, 'htRight']);

      await page.evaluate(() => (window as unknown as BuilderWindow).hot.getPlugin('undoRedo').undo());

      expect(await grid.cellClassNames([[0, 0], [5, 1], [7, 1]])).toEqual(['htCenter', undefined, 'htRight']);

      await page.evaluate(() => (window as unknown as BuilderWindow).hot.getPlugin('undoRedo').undo());

      expect(await grid.cellClassNames([[7, 1], [7, 5], [7, 7]])).toEqual([undefined, undefined, undefined]);
    });

    test('redo applies each alignment step again', async({ page }) => {
      await grid.buildGrid({ data: spreadsheetData(9, 9), dropdownMenu: true });
      await alignFourRanges(page);

      await page.evaluate(() => {
        const { hot } = window as unknown as BuilderWindow;

        hot.getPlugin('undoRedo').undo();
        hot.getPlugin('undoRedo').undo();
        hot.getPlugin('undoRedo').undo();
        hot.getPlugin('undoRedo').undo();
      });

      expect(await grid.cellClassNames([[0, 0], [7, 5], [8, 8]])).toEqual([undefined, undefined, undefined]);

      await page.evaluate(() => (window as unknown as BuilderWindow).hot.getPlugin('undoRedo').redo());

      expect(await grid.cellClassNames([[0, 0], [1, 5], [2, 8]])).toEqual(['htCenter', 'htCenter', 'htCenter']);

      await page.evaluate(() => (window as unknown as BuilderWindow).hot.getPlugin('undoRedo').redo());

      expect(await grid.cellClassNames([[6, 0], [7, 5], [8, 8]])).toEqual(['htRight', 'htRight', 'htRight']);

      await page.evaluate(() => (window as unknown as BuilderWindow).hot.getPlugin('undoRedo').redo());

      expect(await grid.cellClassNames([[0, 0], [5, 1], [8, 2]])).toEqual(['htCenter htMiddle', 'htMiddle', 'htRight htMiddle']);

      await page.evaluate(() => (window as unknown as BuilderWindow).hot.getPlugin('undoRedo').redo());

      expect(await grid.cellClassNames([[0, 6], [5, 7], [8, 8]])).toEqual(['htCenter htBottom', 'htBottom', 'htRight htBottom']);
    });
  });
});
