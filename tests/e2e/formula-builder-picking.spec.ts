import { devices, type Page } from '@playwright/test';
import { test, expect, THEMES_TAG, BUNDLES_TAG, CROSS_BROWSER_TAG } from '../fixtures/test';
import { FormulaBuilderPage } from '../fixtures/pages/FormulaBuilderPage';

// Reference picking with the mouse while a formula is edited. Themes: the presses land on cells
// and header labels whose size and padding each theme sets. Bundles: the fixture loads HyperFormula
// externally on the plain UMD leg. Engines: pointer gestures and modifier clicks.
test.describe('formulaBuilder mouse reference picking', { tag: [THEMES_TAG, BUNDLES_TAG, CROSS_BROWSER_TAG] }, () => {
  let grid: FormulaBuilderPage;

  test.beforeEach(async({ page, theme, bundle }) => {
    grid = new FormulaBuilderPage(page, theme, bundle, 'sorting');
    await grid.goto();
    await grid.selectCellByApi(3, 0);
    await page.keyboard.press('=');
    await expect(grid.editorInput).toBeFocused();
  });

  test('a click inserts the cell reference, and the edit stays on the edited cell', async({ page }) => {
    await grid.cell(0, 1).click();
    await expect(grid.editorInput).toHaveValue('=B1');
    await expect(grid.editorInput).toBeFocused();
    expect(await grid.selectedAll()).toEqual([[3, 0, 3, 0]]);

    await page.keyboard.press('Enter');
    await expect(grid.cell(4, 0)).toBeFocused();
    expect(await grid.sourceAt(3, 0)).toBe('=B1');
    expect(await grid.dataAt(3, 0)).toBe(2);
  });

  test('a pick drag released outside the grid leaves the editor focused and the grid listening', async({ page }) => {
    await grid.cell(0, 1).hover();
    await page.mouse.down();
    await page.mouse.move(5, 5, { steps: 5 });
    await page.mouse.up();

    await expect(grid.editorInput).toBeFocused();
    await expect.poll(() => grid.isListening()).toBe(true);

    await page.keyboard.press('Enter');
    await expect.poll(() => grid.editorOpened()).toBe(false);
    await expect.poll(() => grid.isListening()).toBe(true);
    await page.keyboard.press('ArrowUp');
    expect(await grid.selectedLast()).toEqual([3, 0, 3, 0]);
  });

  test('a pick during a bar-hosted edit keeps the keys in the bar and the grid not listening', async({ page }) => {
    await page.keyboard.press('Escape');
    await expect.poll(() => grid.editorOpened()).toBe(false);
    await grid.openBarEditor();
    await page.keyboard.type('=');

    await grid.cell(0, 1).click();
    await expect(grid.editorInput).toHaveValue('=B1');
    await expect(grid.editorInput).toBeFocused();

    await page.keyboard.type('+1');
    await expect(grid.editorInput).toHaveValue('=B1+1');
    await expect(grid.editorInput).toBeFocused();
    // The grid listens on its own cell `mousedown`; a pick released inside the grid takes the keyboard
    // back from it while the bar edits. The plugin unlistens in a deferred task, so wait for it.
    await expect.poll(() => grid.isListening()).toBe(false);

    // A listening grid would move the selection on ArrowDown. Delete at the end of the text changes
    // nothing in the editor and must not reach the grid either.
    await page.keyboard.press('ArrowDown');
    await page.keyboard.press('Delete');
    expect(await grid.selectedLast()).toEqual([3, 0, 3, 0]);
    await expect(grid.editorInput).toHaveValue('=B1+1');
    expect(await grid.editorOpened()).toBe(true);
    expect(await grid.isListening()).toBe(false);
    await expect(grid.editorInput).toBeFocused();

    // The commit hands the keyboard back to the grid.
    await grid.editorInput.press('End');
    await page.keyboard.press('Enter');
    await expect.poll(() => grid.editorOpened()).toBe(false);
    expect(await grid.sourceAt(3, 0)).toBe('=B1+1');
    await expect.poll(() => grid.isListening()).toBe(true);
    expect(await grid.selectedLast()).toEqual([4, 0, 4, 0]);
    // Row 4 is the fixture's last row, so the listening grid shows itself on ArrowUp.
    await page.keyboard.press('ArrowUp');
    expect(await grid.selectedLast()).toEqual([3, 0, 3, 0]);
  });

  test('a bar-hosted pick dragged out of the grid and released over the bar leaves the grid not listening', async({ page }) => {
    await page.keyboard.press('Escape');
    await expect.poll(() => grid.editorOpened()).toBe(false);
    await grid.openBarEditor();
    await page.keyboard.type('=');

    await grid.drag(grid.cell(1, 1), grid.formulaBar);
    await expect(grid.editorInput).toBeFocused();
    await expect(grid.editorInput).toHaveValue(/^=B/);
    // The release is outside the grid, but the keys still go to the bar.
    await expect.poll(() => grid.isListening()).toBe(false);

    await page.keyboard.press('ArrowDown');
    expect(await grid.selectedLast()).toEqual([3, 0, 3, 0]);
    expect(await grid.editorOpened()).toBe(true);
  });

  test('Escape during a pick drag cancels the edit, and the rest of the drag selects nothing', async({ page }) => {
    await grid.cell(0, 1).hover();
    await page.mouse.down();
    await grid.cell(1, 1).hover();
    await page.keyboard.press('Escape');
    await expect.poll(() => grid.editorOpened()).toBe(false);

    // The grid saw the press as its own: unclaimed, these hovers extended a range from the edited cell.
    await grid.cell(1, 2).hover();
    await grid.cell(2, 2).hover();
    await page.mouse.up();

    expect(await grid.selectedAll()).toEqual([[3, 0, 3, 0]]);
    expect(await grid.sourceAt(3, 0)).toBe('');
  });

  test('a drag across cells inserts a range reference', async({ page }) => {
    await grid.drag(grid.cell(0, 0), grid.cell(1, 1));
    await expect(grid.editorInput).toHaveValue('=A1:B2');
    expect(await grid.selectedAll()).toEqual([[3, 0, 3, 0]]);

    await page.keyboard.press('Enter');
    await expect(grid.cell(4, 0)).toBeFocused();
    expect(await grid.sourceAt(3, 0)).toBe('=A1:B2');
  });

  test('Ctrl/Cmd+click appends a second reference', async({ page }) => {
    // Every click lands on a different cell: two quick clicks on one cell are a double click
    // (`tests/AGENTS.md`).
    await grid.cell(1, 0).click();
    await expect(grid.editorInput).toHaveValue('=A2');

    await page.keyboard.press('+');
    await grid.cell(2, 0).click({ modifiers: ['ControlOrMeta'] });
    await expect(grid.editorInput).toHaveValue('=A2+A3');

    // With the caret right after a reference, Ctrl/Cmd+click does not replace it: it appends the
    // new reference after an argument separator, the way a spreadsheet builds a multi-area list.
    await grid.cell(2, 1).click({ modifiers: ['ControlOrMeta'] });
    await expect(grid.editorInput).toHaveValue('=A2+A3,B3');
  });

  test('Shift+click extends the picked reference to a range, as Shift+click extends a selection', async({ page }) => {
    await grid.cell(0, 1).click();
    await expect(grid.editorInput).toHaveValue('=B1');

    await grid.cell(1, 2).click({ modifiers: ['Shift'] });
    await expect(grid.editorInput).toHaveValue('=B1:C2');
    await expect(grid.editorInput).toBeFocused();
    expect(await grid.selectedAll()).toEqual([[3, 0, 3, 0]]);

    // The range keeps its first anchor, as the grid's selection does.
    await grid.cell(2, 0).click({ modifiers: ['Shift'] });
    await expect(grid.editorInput).toHaveValue('=A1:B3');

    // Once the text changed, a Shift+click picks a single cell again.
    await page.keyboard.press('+');
    await grid.cell(0, 2).click({ modifiers: ['Shift'] });
    await expect(grid.editorInput).toHaveValue('=A1:B3+C1');
  });

  test('a double-click starts a range at the cell, and the next click ends it, with no drag', async() => {
    await grid.cell(0, 1).dblclick();
    await expect(grid.editorInput).toHaveValue('=B1');
    await expect(grid.gridPoliteAnnouncer()).toHaveText('Range started. Click where the range ends.');

    await grid.cell(1, 2).click();
    await expect(grid.editorInput).toHaveValue('=B1:C2');
    await expect(grid.editorInput).toBeFocused();
    expect(await grid.selectedAll()).toEqual([[3, 0, 3, 0]]);

    // The range is done: the next plain click replaces it, as a click replaces any reference at the caret.
    await grid.cell(2, 0).click();
    await expect(grid.editorInput).toHaveValue('=A3');
  });

  test('a double-click on the cell that ends the range keeps the range', async() => {
    await grid.cell(0, 1).dblclick();
    await expect(grid.editorInput).toHaveValue('=B1');

    await grid.cell(1, 2).dblclick();
    await expect(grid.editorInput).toHaveValue('=B1:C2');

    // The double-click started no new range: the next click picks one cell.
    await grid.cell(2, 0).click();
    await expect(grid.editorInput).toHaveValue('=A3');
  });

  test('a click after a click replaces the reference, it does not make a range', async() => {
    await grid.cell(0, 1).click();
    await expect(grid.editorInput).toHaveValue('=B1');

    await grid.cell(1, 2).click();
    await expect(grid.editorInput).toHaveValue('=C2');
  });

  test('typing after the double-click drops the started range, and the next click picks one cell', async({ page }) => {
    await grid.cell(0, 1).dblclick();
    await expect(grid.editorInput).toHaveValue('=B1');

    await page.keyboard.press('+');
    await grid.cell(1, 2).click();
    await expect(grid.editorInput).toHaveValue('=B1+C2');
  });

  test('a double-click on a column header starts a column range, and a click on another header ends it', async() => {
    await grid.columnHeader('B').dblclick();
    await expect(grid.editorInput).toHaveValue('=B:B');
    await expect(grid.gridPoliteAnnouncer()).toHaveText('Range started. Click where the range ends.');

    await grid.columnHeader('C').click();
    await expect(grid.editorInput).toHaveValue('=B:C');
    expect(await grid.selectedAll()).toEqual([[3, 0, 3, 0]]);
    expect(await grid.sortConfig()).toEqual([]);
  });

  test('a double-click on a row header starts a row range, and a click on another header ends it', async() => {
    await grid.rowHeader('2').dblclick();
    await expect(grid.editorInput).toHaveValue('=2:2');

    await grid.rowHeader('3').click();
    await expect(grid.editorInput).toHaveValue('=2:3');
    expect(await grid.selectedAll()).toEqual([[3, 0, 3, 0]]);
  });

  test('Shift+click on a column header extends the picked column to a column range', async() => {
    await grid.columnHeader('B').click();
    await expect(grid.editorInput).toHaveValue('=B:B');

    await grid.columnHeader('C').click({ modifiers: ['Shift'] });
    await expect(grid.editorInput).toHaveValue('=B:C');
  });

  test('a header click after a double-click on a cell picks the header alone', async() => {
    await grid.cell(0, 1).dblclick();
    await expect(grid.editorInput).toHaveValue('=B1');

    await grid.columnHeader('C').click();
    await expect(grid.editorInput).toHaveValue('=C:C');
  });

  test('a cell click after a double-click on a header picks the cell alone', async() => {
    await grid.columnHeader('B').dblclick();
    await expect(grid.editorInput).toHaveValue('=B:B');

    await grid.cell(1, 2).click();
    await expect(grid.editorInput).toHaveValue('=C2');
  });

  test('a column header click inserts a whole-column reference, and a header drag a column range', async({ page }) => {
    await grid.columnHeader('B').click();
    await expect(grid.editorInput).toHaveValue('=B:B');

    await page.keyboard.press('+');
    await grid.drag(grid.columnHeader('B'), grid.columnHeader('C'));
    await expect(grid.editorInput).toHaveValue('=B:B+B:C');
    expect(await grid.selectedAll()).toEqual([[3, 0, 3, 0]]);
  });

  test('a row header click inserts a whole-row reference', async({ page }) => {
    await grid.rowHeader('2').click();
    await expect(grid.editorInput).toHaveValue('=2:2');
    expect(await grid.selectedAll()).toEqual([[3, 0, 3, 0]]);

    await page.keyboard.press('Escape');
    await page.keyboard.press('Escape');
    await expect(grid.cell(3, 0)).toBeFocused();
    expect(await grid.sourceAt(3, 0)).toBe('');
  });

  test('a header pick does not sort the column, while a plain header click does', async({ page }) => {
    await grid.columnHeader('B').click();
    await expect(grid.editorInput).toHaveValue('=B:B');
    expect(await grid.sortConfig()).toEqual([]);

    await page.keyboard.press('Enter');
    await expect(grid.cell(4, 0)).toBeFocused();
    expect(await grid.sortConfig()).toEqual([]);

    // Positive control: with no edit open the same header press sorts.
    await grid.columnHeader('B').click();
    await expect.poll(() => grid.sortConfig()).toEqual([{ column: 1, sortOrder: 'asc' }]);
  });
});

// The grid answers a double-click on its own: the editor manager opens the cell's editor, and
// EditableHeaders opens a header's rename input. A double-click that starts a range must do neither
// while the formula edit is open.
test.describe('formulaBuilder double-click range keeps the formula edit', { tag: [THEMES_TAG, BUNDLES_TAG, CROSS_BROWSER_TAG] }, () => {
  let grid: FormulaBuilderPage;

  test.beforeEach(async({ page, theme, bundle }) => {
    grid = new FormulaBuilderPage(page, theme, bundle);
    await grid.goto();
  });

  test('in an edit started from a range, the range is inserted and Enter commits it', async({ page }) => {
    await grid.drag(grid.cell(0, 0), grid.cell(1, 1));
    await page.keyboard.press('=');
    await expect(grid.editorInput).toBeFocused();

    await grid.cell(3, 0).dblclick();
    await expect(grid.editorInput).toHaveValue('=A4');
    expect(await grid.editorOpened()).toBe(true);

    await grid.cell(4, 1).click();
    await expect(grid.editorInput).toHaveValue('=A4:B5');

    await page.keyboard.press('Enter');
    await expect.poll(() => grid.sourceAt(0, 0)).toBe('=A4:B5');
    expect(await grid.editorOpened()).toBe(false);
  });

  test('a Ctrl/Cmd+double-click on a cell keeps the edit open, and Enter commits it', async({ page }) => {
    await grid.selectCellByApi(3, 0);
    await page.keyboard.press('=');
    await expect(grid.editorInput).toBeFocused();

    // Each Ctrl/Cmd press appends, as two Ctrl/Cmd+clicks do, and the double-click starts no range.
    await grid.cell(0, 1).dblclick({ modifiers: ['ControlOrMeta'] });
    await expect(grid.editorInput).toHaveValue('=B1,B1');
    expect(await grid.editorOpened()).toBe(true);

    await page.keyboard.press('Enter');
    await expect.poll(() => grid.sourceAt(3, 0)).toBe('=B1,B1');
    expect(await grid.editorOpened()).toBe(false);
  });

  test('with editableHeaders on, a header double-click opens no rename input over the edit', async({ page }) => {
    await grid.updateGridSettings({ editableHeaders: true });
    await grid.selectCellByApi(3, 0);
    await page.keyboard.press('=');
    await expect(grid.editorInput).toBeFocused();

    await grid.columnHeader('B').dblclick();
    await expect(grid.editorInput).toHaveValue('=B:B');
    await expect(grid.editorInput).toBeFocused();
    await expect(page.locator('.htEditableHeaderInput')).toBeHidden();

    await grid.columnHeader('C').click();
    await expect(grid.editorInput).toHaveValue('=B:C');

    // Positive control: with no edit open the same double-click opens the rename input.
    await page.keyboard.press('Escape');
    await page.keyboard.press('Escape');
    await grid.columnHeader('B').dblclick();
    await expect(page.locator('.htEditableHeaderInput')).toBeVisible();
  });
});

// Core clears the page's text selection on every press on a cell or header. WebKit ties a focused
// text field's caret to that selection, so the clear moved the formula editor's caret before the `=`,
// and a pick of an edit started from a range or a header selection inserted nothing there.
test.describe('formulaBuilder picking in an edit started from a range or a header selection', { tag: [THEMES_TAG, BUNDLES_TAG, CROSS_BROWSER_TAG] }, () => {
  for (const [start, target, reference] of [
    ['a range', 'a cell', '=B2'],
    ['a range', 'a column header', '=B:B'],
    ['a column header', 'a cell', '=B2'],
    ['a column header', 'a column header', '=B:B'],
  ] as const) {
    test(`a pick of ${target} in an edit started from ${start} inserts the reference`, async({ page, theme, bundle }) => {
      const grid = new FormulaBuilderPage(page, theme, bundle);

      await grid.goto();

      if (start === 'a range') {
        await grid.drag(grid.cell(0, 0), grid.cell(2, 0));
      } else {
        await grid.columnHeader('A').click();
      }

      await page.keyboard.press('=');
      await expect(grid.editorInput).toBeFocused();

      await (target === 'a cell' ? grid.cell(1, 1) : grid.columnHeader('B')).click();

      await expect(grid.editorInput).toHaveValue(reference);
      await expect(grid.editorInput).toBeFocused();
    });
  }
});

// ManualColumnMove and ManualRowMove arm a move on a press on a header of the selected range. A header
// pick claims the press before they see it, so they arm nothing: no guideline, and no move on release,
// which closed the edit and saved what was typed into the edited cell.
test.describe('formulaBuilder header picking with manual moves', { tag: [THEMES_TAG, BUNDLES_TAG, CROSS_BROWSER_TAG] }, () => {
  let grid: FormulaBuilderPage;

  test.beforeEach(async({ theme, bundle, page }) => {
    grid = new FormulaBuilderPage(page, theme, bundle);
    await grid.goto();
    await grid.updateGridSettings({ manualColumnMove: true, manualRowMove: true });
  });

  test('a pick dragged across the headers of a selected column moves no column', async({ page }) => {
    await grid.columnHeader('A').click();
    await page.keyboard.press('=');
    await expect(grid.editorInput).toBeFocused();

    await grid.drag(grid.columnHeader('A'), grid.columnHeader('C'));

    await expect(grid.editorInput).toHaveValue('=A:C');
    expect(await grid.editorOpened()).toBe(true);
    expect(await grid.indexSequence('col')).toEqual([0, 1, 2]);

    await page.keyboard.press('Escape');
    await expect.poll(() => grid.editorOpened()).toBe(false);
    expect(await grid.sourceAt(0, 0)).toBe(1);
  });

  test('a pick dragged across the headers of a selected row moves no row', async({ page }) => {
    await grid.rowHeader('1').click();
    await page.keyboard.press('=');
    await expect(grid.editorInput).toBeFocused();

    await grid.drag(grid.rowHeader('1'), grid.rowHeader('3'));

    await expect(grid.editorInput).toHaveValue('=1:3');
    expect(await grid.editorOpened()).toBe(true);
    expect(await grid.indexSequence('row')).toEqual([0, 1, 2, 3, 4]);

    await page.keyboard.press('Escape');
    await expect.poll(() => grid.editorOpened()).toBe(false);
    expect(await grid.sourceAt(0, 0)).toBe(1);
  });

  test('a pick dragged across the headers of a selected column draws no move guideline', async({ page }) => {
    await grid.columnHeader('A').click();
    await page.keyboard.press('=');
    await expect(grid.editorInput).toBeFocused();

    await grid.columnHeader('A').hover();
    await page.mouse.down();
    await grid.columnHeader('C').hover();

    // The grid's root element carries the class while ManualColumnMove draws its guideline.
    expect(await page.evaluate(() => (window as unknown as { hot: { rootElement: HTMLElement } })
      .hot.rootElement.classList.contains('on-moving--columns'))).toBe(false);

    await page.mouse.up();
  });

  test('a release after a pick that ended on a window blur moves no column', async({ page }) => {
    await grid.columnHeader('A').click();
    await page.keyboard.press('=');
    await expect(grid.editorInput).toBeFocused();

    await grid.columnHeader('A').hover();
    await page.mouse.down();
    await grid.columnHeader('C').hover();
    // The pick ends without a `mouseup`; the next release on the page must not finish a move.
    await page.evaluate(() => window.dispatchEvent(new Event('blur')));
    await page.mouse.up();

    expect(await grid.indexSequence('col')).toEqual([0, 1, 2]);
    expect(await grid.editorOpened()).toBe(true);
  });

  test('a column header drag with no edit open still moves the column', async() => {
    await grid.columnHeader('A').click();
    await grid.drag(grid.columnHeader('A'), grid.columnHeader('C'));

    await expect.poll(() => grid.indexSequence('col')).not.toEqual([0, 1, 2]);
  });
});

// MergeCells: a range picked through a merged cell grows over the whole merge, as the grid's own
// selection does, so the inserted reference never cuts a merge.
test.describe('formulaBuilder picking over merged cells', { tag: [THEMES_TAG, BUNDLES_TAG, CROSS_BROWSER_TAG] }, () => {
  let grid: FormulaBuilderPage;

  test.beforeEach(async({ page, theme, bundle }) => {
    grid = new FormulaBuilderPage(page, theme, bundle, 'sorting');
    await grid.goto();
    await grid.updateGridSettings({ mergeCells: [{ row: 0, col: 0, rowspan: 2, colspan: 2 }] });
    await grid.selectCellByApi(3, 0);
    await page.keyboard.press('=');
    await expect(grid.editorInput).toBeFocused();
  });

  test('a drag onto a merged cell inserts a range that covers the whole merge', async() => {
    await grid.drag(grid.cell(2, 0), grid.cell(0, 0));
    await expect(grid.editorInput).toHaveValue('=A1:B3');
    expect(await grid.selectedAll()).toEqual([[3, 0, 3, 0]]);
  });

  test('a click on a merged cell inserts its first cell', async() => {
    await grid.cell(0, 0).click();
    await expect(grid.editorInput).toHaveValue('=A1');
  });
});

// A pick with the caret inside an existing reference replaces that reference, the way Google Sheets
// does it, instead of inserting into the middle of the token (after the `:` of a range) or
// committing the edit (inside a cell address). The replace rule lives in hyperformula-ui
// (`RefController.refTokenAtCaret()`); these pin that the grid hands the press to it. The edits
// open with Enter, so the arrows move the caret instead of closing a typed-open edit.
test.describe('formulaBuilder picking inside an existing reference', { tag: [THEMES_TAG, BUNDLES_TAG, CROSS_BROWSER_TAG] }, () => {
  let grid: FormulaBuilderPage;

  test.beforeEach(async({ page, theme, bundle }) => {
    grid = new FormulaBuilderPage(page, theme, bundle, 'sorting');
    await grid.goto();
  });

  test('a drag with the caret after the colon of a range replaces the whole range', async({ page }) => {
    await grid.selectCellByApi(2, 2);
    await page.keyboard.press('Enter');
    await expect(grid.editorInput).toHaveValue('=SUM(C1:C2)');
    // `=SUM(C1:C2|)` -> `=SUM(C1:C|2)` -> `=SUM(C1:|C2)`: the arrows move the caret, because the
    // character before it is not a reference opener until the caret lands after the colon.
    await page.keyboard.press('ArrowLeft');
    await page.keyboard.press('ArrowLeft');
    await page.keyboard.press('ArrowLeft');

    await grid.drag(grid.cell(0, 0), grid.cell(1, 1));
    await expect(grid.editorInput).toHaveValue('=SUM(A1:B2)');
    await expect(grid.editorInput).toBeFocused();
    expect(await grid.selectedAll()).toEqual([[2, 2, 2, 2]]);

    await page.keyboard.press('Enter');
    await expect(grid.cell(3, 2)).toBeFocused();
    expect(await grid.sourceAt(2, 2)).toBe('=SUM(A1:B2)');
    expect(await grid.dataAt(2, 2)).toBe(10);
  });

  test('a click with the caret inside a cell reference replaces it and keeps the edit open', async({ page }) => {
    await grid.selectCellByApi(0, 2);
    await page.keyboard.press('Enter');
    await expect(grid.editorInput).toHaveValue('=A1+B1');
    // `=A1+B1|` -> `=A1+B|1`.
    await page.keyboard.press('ArrowLeft');

    await grid.cell(1, 0).click();
    await expect(grid.editorInput).toHaveValue('=A1+A2');
    await expect(grid.editorInput).toBeFocused();
    expect(await grid.editorOpened()).toBe(true);
    expect(await grid.selectedAll()).toEqual([[0, 2, 0, 2]]);

    await page.keyboard.press('Escape');
    await page.keyboard.press('Escape');
    await expect(grid.cell(0, 2)).toBeFocused();
    expect(await grid.sourceAt(0, 2)).toBe('=A1+B1');
  });
});

// NestedHeaders: a header pick must claim the press before NestedHeaders (and ColumnSorting) see
// it, also after the plugin re-registers its hooks, while a press with no edit open keeps the
// nested-header selection behavior.
test.describe('formulaBuilder picking with nested headers', { tag: [THEMES_TAG, BUNDLES_TAG, CROSS_BROWSER_TAG] }, () => {
  let grid: FormulaBuilderPage;

  test.beforeEach(async({ page, theme, bundle }) => {
    grid = new FormulaBuilderPage(page, theme, bundle, 'nested');
    await grid.goto();
  });

  /**
   * Picks the nested group header "Inputs" (spanning A and B) into a formula typed in A4, and
   * asserts the pick claimed the press: a column reference is inserted, the grid selection stays
   * on the edited cell, and nothing is sorted.
   */
  async function pickGroupHeader(page: FormulaBuilderPage['page']): Promise<void> {
    await grid.selectCellByApi(3, 0);
    await page.keyboard.press('=');
    await expect(grid.editorInput).toBeFocused();

    await grid.columnHeader('Inputs').click();
    // A group header covers columns A and B, and a pick of it inserts both, the way a click on it
    // selects both.
    await expect(grid.editorInput).toHaveValue('=A:B');
    await expect(grid.editorInput).toBeFocused();
    expect(await grid.editorOpened()).toBe(true);
    expect(await grid.selectedAll()).toEqual([[3, 0, 3, 0]]);
    expect(await grid.sortConfig()).toEqual([]);
  }

  test('a pick on a nested group header inserts a reference and does not select the span', async({ page }) => {
    await pickGroupHeader(page);
  });

  test('with no edit open, Ctrl/Cmd+click on a sortable nested group header still selects its whole span', async() => {
    await grid.selectCellByApi(3, 0);

    await grid.columnHeader('Inputs').click({ modifiers: ['ControlOrMeta'] });
    // A second layer from the top header level over both grouped columns and every row.
    await expect.poll(() => grid.selectedAll()).toEqual([[3, 0, 3, 0], [-2, 0, 4, 1]]);
    expect(await grid.editorOpened()).toBe(false);
  });

  test('a nested header pick still claims the press after the plugin is rebuilt by a settings change', async({ page }) => {
    // Turning the bar off and on rebuilds the plugin, which re-registers its hooks after
    // NestedHeaders registered its own.
    await grid.updateFormulaBuilderSettings(false);
    await expect(grid.formulaBarHost).toHaveCount(0);
    await grid.updateFormulaBuilderSettings(true);
    await expect(grid.formulaBar).toBeVisible();

    await pickGroupHeader(page);
  });

  test('a nested header pick still claims the press after a theme switch', async({ page }) => {
    const target = await grid.switchToAnotherTheme();

    // The builder was rebuilt for the new theme (its bar carries the new class).
    await expect(grid.formulaBar).toHaveClass(new RegExp(`\\b${target}\\b`));

    await pickGroupHeader(page);
  });
});

// A pick after a sort: the reference must name the data the user clicked, highlight the clicked cell,
// and commit the clicked cell's value, whatever order the sort left the grid and the engine in.
test.describe('formulaBuilder picking on a sorted grid', { tag: [THEMES_TAG, BUNDLES_TAG] }, () => {
  let grid: FormulaBuilderPage;

  test.beforeEach(async({ page, theme, bundle }) => {
    grid = new FormulaBuilderPage(page, theme, bundle, 'sorting');
    await grid.goto();
  });

  test('a click inserts the reference of the clicked data, highlights the clicked cell, and commits its value', async({ page }) => {
    await grid.sortBy(1, 'desc');
    // Column B descending: the row that holds 6 is now the first row. The Formulas plugin reorders
    // the engine's sheet with the sort, so that row is the engine's first row too, and `B1` names it.
    await grid.expectCell(0, 1, '6');

    await grid.selectCellByApi(3, 0);
    await page.keyboard.press('=');
    await expect(grid.editorInput).toBeFocused();

    await grid.cell(0, 1).click();
    await expect(grid.editorInput).toHaveValue('=B1');
    await expect(grid.cell(0, 1)).toHaveClass(/ht-formula-ref-/);
    await expect(grid.cell(1, 1)).not.toHaveClass(/ht-formula-ref-/);

    await page.keyboard.press('Enter');
    await expect.poll(() => grid.dataAt(3, 0)).toBe(6);
  });
});

// A pick on a grid that trims a row: the visual row of a cell and its HyperFormula row differ, and
// the plugin must translate both ways. A sort keeps them equal, so only a trimming map shows it.
test.describe('formulaBuilder picking on a grid with a trimmed row', { tag: [THEMES_TAG, BUNDLES_TAG] }, () => {
  test('a click inserts the reference of the clicked data, highlights the clicked cell, and commits its value', async({ page, theme, bundle }) => {
    const grid = new FormulaBuilderPage(page, theme, bundle, 'filtered');

    await grid.goto();
    // Visual row 0 is physical row 1, which HyperFormula calls row 2 (A2).
    await grid.expectCell(0, 0, '3');

    await grid.selectCellByApi(2, 0);
    await page.keyboard.press('=');
    await expect(grid.editorInput).toBeFocused();

    await grid.cell(0, 1).click();
    await expect(grid.editorInput).toHaveValue('=B2');
    await expect(grid.cell(0, 1)).toHaveClass(/ht-formula-ref-/);
    await expect(grid.cell(1, 1)).not.toHaveClass(/ht-formula-ref-/);

    await page.keyboard.press('Enter');
    await expect.poll(() => grid.dataAt(2, 0)).toBe(4);
    expect(await grid.sourceAt(2, 0)).toBe('=B2');
  });
});

// A pick claims the press from the grid's own handlers, but not from the document: a menu that
// closes on an outside press has to close on a pick too. The legs are the spec's own (one set per
// spec): themes size the menu and the cells it may cover, and engines dispatch the press to the document.
test.describe('formulaBuilder picking with a menu open', { tag: [THEMES_TAG, BUNDLES_TAG, CROSS_BROWSER_TAG] }, () => {
  test('a pick closes an open dropdown menu and still inserts the reference', async({ page, theme, bundle }) => {
    const grid = new FormulaBuilderPage(page, theme, bundle, 'menus');

    await grid.goto();
    await grid.selectCellByApi(3, 0);
    await page.keyboard.press('=');
    await expect(grid.editorInput).toBeFocused();

    await grid.openDropdownMenuByApi();
    await grid.cell(0, 1).click();

    await expect(grid.dropdownMenu).toBeHidden();
    await expect(grid.editorInput).toHaveValue('=B1');
  });
});

// A pick sets only the grid's own flag, so the press still bubbles to the dropdown arrow's listener on
// the root element, which must leave a claimed press alone. Themes: the arrow's size and the cell's
// padding place it. Engines: the modifier click.
test.describe('formulaBuilder picking on a dropdown arrow', { tag: [THEMES_TAG, BUNDLES_TAG, CROSS_BROWSER_TAG] }, () => {
  let grid: FormulaBuilderPage;

  test.beforeEach(async({ page, theme, bundle }) => {
    grid = new FormulaBuilderPage(page, theme, bundle, 'dropdown');
    await grid.goto();
    await grid.selectCellByApi(3, 0);
    await page.keyboard.press('=');
    await expect(grid.editorInput).toBeFocused();
  });

  test('a click on the arrow inserts the reference and keeps the formula edit', async({ page }) => {
    await grid.countBeginEditing();
    await grid.dropdownArrow(0, 1).click();
    await expect(grid.editorInput).toHaveValue('=B1');
    await expect(grid.editorInput).toBeFocused();
    expect(await grid.beginEditingCount()).toBe(0);

    await page.keyboard.press('Enter');
    await expect.poll(() => grid.sourceAt(3, 0)).toBe('=B1');
  });

  test('Ctrl/Cmd+click on the arrow inserts the reference and keeps the formula edit', async({ page }) => {
    await grid.dropdownArrow(0, 1).click({ modifiers: ['ControlOrMeta'] });
    await expect(grid.editorInput).toHaveValue('=B1');
    await expect(grid.editorInput).toBeFocused();

    await page.keyboard.press('Enter');
    await expect.poll(() => grid.sourceAt(3, 0)).toBe('=B1');
  });
});

// Other plugins act on a press from their own `beforeOnCellMouseDown` listeners, which run after the
// pick and do not read its claim. A press on one of their controls is left to the plugin; a press next
// to one picks, and the control does not act.
test.describe('formulaBuilder picking next to other plugins\' controls', { tag: [THEMES_TAG, BUNDLES_TAG, CROSS_BROWSER_TAG] }, () => {
  let grid: FormulaBuilderPage;

  test.beforeEach(async({ page, theme, bundle }) => {
    grid = new FormulaBuilderPage(page, theme, bundle, 'checkboxes');
    await grid.goto();
    await grid.selectCellByApi(3, 0);
    await page.keyboard.press('=');
    await expect(grid.editorInput).toBeFocused();
  });

  test('a press on the "check all" header checkbox checks the column and inserts nothing', async() => {
    await grid.headerCheckbox().click();
    await expect.poll(() => Promise.all([0, 1, 2, 3, 4].map(row => grid.dataAt(row, 3))))
      .toEqual([true, true, true, true, true]);
    await expect(grid.editorInput).toHaveValue('=');
  });

  test('a press on the header label picks the column and leaves its checkboxes', async() => {
    await grid.columnHeaderLabel('D').click();
    await expect(grid.editorInput).toHaveValue('=D:D');
    expect(await Promise.all([0, 1, 2, 3, 4].map(row => grid.dataAt(row, 3))))
      .toEqual([true, false, true, false, false]);
  });

  test('a press on a checkbox cell picks the cell and leaves the checkbox unchecked', async({ page }) => {
    await grid.cellCheckbox(1, 3).click();
    await expect(grid.editorInput).toHaveValue('=D2');
    await expect(grid.cellCheckbox(1, 3)).not.toBeChecked();

    await page.keyboard.press('Enter');
    await expect.poll(() => grid.sourceAt(3, 0)).toBe('=D2');
    expect(await grid.dataAt(1, 3)).toBe(false);
  });

  test('a press on a row\'s selection checkbox selects the row and inserts nothing', async() => {
    await grid.rowSelectionHeader(1).click();
    await expect.poll(() => grid.selectedRows()).toEqual([1]);
    await expect(grid.editorInput).toHaveValue('=');
  });

  test('a press on the row number picks the row and selects no row', async() => {
    await grid.rowNumberHeader(1).click();
    await expect(grid.editorInput).toHaveValue('=2:2');
    expect(await grid.selectedRows()).toEqual([]);
  });

  test('a click that moves the edit from the formula bar into the cell selects no row', async({ page }) => {
    await page.keyboard.press('Escape');
    await grid.selectCellByApi(0, 2);
    await grid.barFormulaArea.click();
    await expect(grid.editorInput).toBeFocused();

    await grid.cell(0, 2).click();
    await expect(grid.inlineEditor).toBeVisible();
    expect(await grid.selectedRows()).toEqual([]);
  });
});

// With no `height` the window scrolls the grid, so the pick's edge auto-scroller has to scroll the
// page: the grid's holder never overflows, and DragToScroll stays out of a claimed press. Themes: the
// row heights decide how many rows fit the viewport. Engines: a pointer held past the window edge.
test.describe('formulaBuilder picking in a window-scrolled grid', { tag: [THEMES_TAG, BUNDLES_TAG, CROSS_BROWSER_TAG] }, () => {
  /**
   * Starts a reference drag on B1 and holds the pointer 40px below the viewport, over column B.
   *
   * @param {Page} page The page.
   * @param {FormulaBuilderPage} grid The grid page object.
   * @param {string} browserName The engine.
   */
  async function holdDragBelowViewport(page: Page, grid: FormulaBuilderPage, browserName: string): Promise<void> {
    const viewport = page.viewportSize();
    const start = await grid.cell(0, 1).boundingBox();
    const pointerX = (start?.x ?? 0) + 10;
    const lastPixelRow = (viewport?.height ?? 0) - 1;
    const belowViewport = (viewport?.height ?? 0) + 40;

    // The press lands 10px inside B1's start edge, on the X the pointer keeps for the whole drag. Every
    // variant shows that part of B1, so the press scrolls nothing. A press on the cell's centre scrolls
    // the columns first where the holder shows only the start of B1 (`split-scroll`), by 150px or by
    // 200px depending on which of Playwright's attempts gets through, and at 200px an X read before the
    // press is over column C.
    await grid.cell(0, 1).hover({ position: { x: 10, y: (start?.height ?? 0) / 2 } });
    await page.mouse.down();
    // The drag runs to the viewport's last pixel row: the auto-scroller does nothing there, since its
    // edge zone starts past the viewport's bottom edge.
    await page.mouse.move(pointerX, lastPixelRow, { steps: 10 });
    // The pointer rests on a cell of column B, so the range can only end in that column.
    expect(await grid.cellTestIdAtPoint(pointerX, lastPixelRow)).toMatch(/^cell-\d+-1$/);

    if (browserName === 'firefox') {
      // Playwright's Firefox delivers a held-button move past the viewport edge as `clientY: -85`
      // with `buttons: 0` (measured at 1280x720: y 720 arrives as sent, y 721 and beyond do not),
      // which reads as a release outside the window and ends the drag. A browser keeps sending
      // `mousemove` to the document with the button held there, so the move past the edge is
      // dispatched as that event.
      await page.evaluate(({ x, y }) => {
        document.dispatchEvent(new MouseEvent('mousemove', {
          bubbles: true, cancelable: true, view: window, clientX: x, clientY: y, buttons: 1,
        }));
      }, { x: pointerX, y: belowViewport });
    } else {
      await page.mouse.move(pointerX, belowViewport);
    }
  }

  test('a reference drag held below the viewport scrolls the page and extends the range', async({ page, theme, bundle, browserName }) => {
    const grid = new FormulaBuilderPage(page, theme, bundle, 'window-scroll');

    await grid.goto();
    await grid.selectCellByApi(0, 0);
    await page.keyboard.press('=');
    await expect(grid.editorInput).toBeFocused();

    const scrollY = () => page.evaluate(() => window.scrollY);
    const endRow = async() => Number((await grid.editorInput.inputValue()).match(/^=B1:B(\d+)$/)?.[1] ?? 0);

    expect(await scrollY()).toBe(0);
    // The page scrolls, and the grid's own holder does not.
    expect(await page.evaluate(() => document.documentElement.scrollHeight > window.innerHeight)).toBe(true);
    expect(await grid.grid.locator('.ht_master > .wtHolder').evaluate(holder => holder.scrollHeight > holder.clientHeight))
      .toBe(false);

    await holdDragBelowViewport(page, grid, browserName);

    // The pointer stays past the bottom edge: the auto-scroller keeps stepping on its own until the
    // page has brought row 26 into view. The editor takes the reference on the release.
    await expect.poll(scrollY).toBeGreaterThan(0);
    await expect(grid.cell(25, 1)).toBeInViewport();

    await page.mouse.up();
    await expect(grid.editorInput).toHaveValue(/^=B1:B\d{2}$/);
    expect(await endRow()).toBeGreaterThan(20);
  });

  test('a reference drag held below the viewport scrolls the page when the holder scrolls only the columns', async({ page, theme, bundle, browserName }) => {
    const grid = new FormulaBuilderPage(page, theme, bundle, 'split-scroll');

    await grid.goto();
    await grid.updateGridSettings({ data: Array.from({ length: 60 }, (_, row) => [row + 1, (row + 1) * 2, '']) });
    await grid.selectCellByApi(0, 0);
    await page.keyboard.press('=');
    await expect(grid.editorInput).toBeFocused();

    const holder = grid.grid.locator('.ht_master > .wtHolder');
    const scrollY = () => page.evaluate(() => window.scrollY);
    const endRow = async() => Number((await grid.editorInput.inputValue()).match(/^=B1:B(\d+)$/)?.[1] ?? 0);

    expect(await scrollY()).toBe(0);
    // The window scrolls the rows; the holder is as tall as the table and scrolls only the columns.
    expect(await page.evaluate(() => document.documentElement.scrollHeight > window.innerHeight)).toBe(true);
    expect(await holder.evaluate(element => element.scrollHeight > element.clientHeight)).toBe(false);
    expect(await holder.evaluate(element => element.scrollWidth > element.clientWidth)).toBe(true);

    await holdDragBelowViewport(page, grid, browserName);

    await expect.poll(scrollY).toBeGreaterThan(0);
    await expect(grid.cell(25, 1)).toBeInViewport();
    // The pointer is held inside the holder's inline edges, so the page scrolled and the columns did not.
    expect(await holder.evaluate(element => element.scrollLeft)).toBe(0);

    await page.mouse.up();
    await expect(grid.editorInput).toHaveValue(/^=B1:B\d{2}$/);
    expect(await endRow()).toBeGreaterThan(20);
  });
});

// A drag held on a header clamps to the first visible track: after the grid scrolled, the first row or
// column is out of view, and a range that starts there would reach far past anything on screen. The
// frozen band counts as visible, so a frozen grid clamps to its own first track.
test.describe('formulaBuilder picking onto the headers of a scrolled grid', { tag: [THEMES_TAG, BUNDLES_TAG, CROSS_BROWSER_TAG] }, () => {
  test('a drag from a cell up onto the column header starts at the first visible row', async({ page, theme, bundle }) => {
    const grid = new FormulaBuilderPage(page, theme, bundle);

    await grid.goto();
    await page.evaluate(() => {
      const hot = (window as unknown as { hot: { loadData(data: unknown[][]): void } }).hot;

      hot.loadData(Array.from({ length: 100 }, (_, row) => [row + 1, '', '']));
    });
    await page.evaluate(() => {
      (window as unknown as { hot: { scrollViewportTo(options: { row: number }): void } }).hot
        .scrollViewportTo({ row: 50 });
    });
    await expect.poll(() => page.evaluate(
      () => (window as unknown as { hot: { getFirstFullyVisibleRow(): number } }).hot.getFirstFullyVisibleRow()
    )).toBeGreaterThan(20);

    const firstVisible = await page.evaluate(
      () => (window as unknown as { hot: { getFirstFullyVisibleRow(): number } }).hot.getFirstFullyVisibleRow()
    );
    const editedRow = firstVisible + 1;

    await grid.selectCellByApi(editedRow, 0);
    await page.keyboard.press('=');
    await expect(grid.editorInput).toBeFocused();

    const targetRow = firstVisible + 3;
    const start = await grid.cell(targetRow, 1).boundingBox();
    const header = await grid.columnHeaderLabel('B').boundingBox();

    await grid.cell(targetRow, 1).hover();
    await page.mouse.down();
    await page.mouse.move((start?.x ?? 0) + 10, (header?.y ?? 0) + (header?.height ?? 0) / 2, { steps: 10 });
    await page.mouse.up();

    const startRow = firstVisible + 1;

    await expect(grid.editorInput).toHaveValue(`=B${startRow}:B${targetRow + 1}`);
  });
});

// A frozen band is always on screen, so a header hover in a scrolled frozen grid clamps to its first track.
test.describe('formulaBuilder picking onto the headers of a scrolled frozen grid', { tag: [THEMES_TAG, BUNDLES_TAG, CROSS_BROWSER_TAG] }, () => {
  test('a drag from a cell up onto the column header starts at the frozen first row', async({ page, theme, bundle }) => {
    const grid = new FormulaBuilderPage(page, theme, bundle, 'frozen');

    await grid.goto();
    await page.evaluate(() => {
      const hot = (window as unknown as { hot: { loadData(data: unknown[][]): void; scrollViewportTo(o: { row: number }): void } }).hot;

      hot.loadData(Array.from({ length: 100 }, (_, row) => [row + 1, '', '']));
      hot.scrollViewportTo({ row: 50 });
    });

    await expect.poll(() => page.evaluate(
      () => (window as unknown as { hot: { getFirstFullyVisibleRow(): number } }).hot.getFirstFullyVisibleRow()
    )).toBeGreaterThan(20);
    await grid.selectCellByApi(0, 0);
    await page.keyboard.press('=');
    await expect(grid.editorInput).toBeFocused();

    const targetRow = await page.evaluate(
      () => (window as unknown as { hot: { getFirstFullyVisibleRow(): number } }).hot.getFirstFullyVisibleRow()
    ) + 2;
    const start = await grid.cell(targetRow, 1).boundingBox();
    const header = await grid.columnHeaderLabel('B').boundingBox();

    await grid.cell(targetRow, 1).hover();
    await page.mouse.down();
    await page.mouse.move((start?.x ?? 0) + 10, (header?.y ?? 0) + (header?.height ?? 0) / 2, { steps: 10 });
    await page.mouse.up();

    await expect(grid.editorInput).toHaveValue(`=B1:B${targetRow + 1}`);
  });

  test('a drag onto the column header skips a hidden first row of the frozen band', async({ page, theme, bundle }) => {
    const grid = new FormulaBuilderPage(page, theme, bundle, 'frozen');

    await grid.goto();
    await grid.updateGridSettings({ hiddenRows: { rows: [0] } });
    await grid.selectCellByApi(4, 0);
    await page.keyboard.press('=');
    await expect(grid.editorInput).toBeFocused();

    await grid.drag(grid.cell(4, 2), grid.columnHeaderLabel('C'));

    await expect(grid.editorInput).toHaveValue('=C2:C5');
  });

  test('a drag onto the row header skips a hidden first column of the frozen band', async({ page, theme, bundle }) => {
    const grid = new FormulaBuilderPage(page, theme, bundle, 'frozen');

    await grid.goto();
    await grid.updateGridSettings({ hiddenColumns: { columns: [0] } });
    await grid.selectCellByApi(4, 1);
    await page.keyboard.press('=');
    await expect(grid.editorInput).toBeFocused();

    await grid.drag(grid.cell(2, 2), grid.rowHeader('3'));

    await expect(grid.editorInput).toHaveValue('=B3:C3');
  });

  test('a drag onto the column header starts at the first visible row when limitFixedToViewport draws no frozen row', async({ page, theme, bundle }) => {
    const grid = new FormulaBuilderPage(page, theme, bundle, 'frozen');

    await grid.goto();
    // The first row is taller than the 320px grid (sized here, the fixture's root grows with its rows), so `limitFixedToViewport` draws none of the one row
    // `fixedRowsTop` asks for: the option still says 1, the drawn band is 0.
    await page.evaluate(() => {
      const hot = (window as unknown as { hot: {
        loadData(data: unknown[][]): void;
        updateSettings(settings: object): void;
        scrollViewportTo(o: { row: number }): void;
      } }).hot;

      hot.loadData(Array.from({ length: 100 }, (_, row) => [row + 1, '', '']));
      hot.updateSettings({
        height: 320,
        limitFixedToViewport: true,
        rowHeights: (row: number) => (row === 0 ? 400 : undefined),
      });
      hot.scrollViewportTo({ row: 50 });
    });

    const readCounts = () => page.evaluate(() => {
      const hot = (window as unknown as { hot: {
        getSettings(): { fixedRowsTop: number };
        view: { countFixedRowsTop(): number };
        getFirstFullyVisibleRow(): number;
      } }).hot;

      return {
        raw: hot.getSettings().fixedRowsTop,
        drawn: hot.view.countFixedRowsTop(),
        scrolled: hot.getFirstFullyVisibleRow() > 20,
      };
    });

    await expect.poll(readCounts).toEqual({ raw: 1, drawn: 0, scrolled: true });

    const firstVisible = await page.evaluate(
      () => (window as unknown as { hot: { getFirstFullyVisibleRow(): number } }).hot.getFirstFullyVisibleRow()
    );

    await grid.selectCellByApi(firstVisible + 1, 0);
    await page.keyboard.press('=');
    await expect(grid.editorInput).toBeFocused();

    const targetRow = firstVisible + 3;
    const start = await grid.cell(targetRow, 1).boundingBox();
    const header = await grid.columnHeaderLabel('B').boundingBox();

    await grid.cell(targetRow, 1).hover();
    await page.mouse.down();
    await page.mouse.move((start?.x ?? 0) + 10, (header?.y ?? 0) + (header?.height ?? 0) / 2, { steps: 10 });
    await page.mouse.up();

    await expect(grid.editorInput).toHaveValue(`=B${firstVisible + 1}:B${targetRow + 1}`);
  });
});

// A pick on a cell that shows a link inserts the reference and leaves the link alone: the claim
// prevents the `mousedown` default only, and the browser follows an anchor on the `click` after it.
test.describe('formulaBuilder picking a cell that shows a link', { tag: [THEMES_TAG, BUNDLES_TAG, CROSS_BROWSER_TAG] }, () => {
  for (const [name, row, col, reference] of [
    ['a HYPERLINK formula', 0, 1, '=B1'],
    ['an AutoLink URL', 0, 2, '=C1'],
  ] as const) {
    test(`a click on ${name} inserts the reference and follows no link`, async({ page, theme, bundle }) => {
      const grid = new FormulaBuilderPage(page, theme, bundle, 'hyperlink');

      await grid.goto();
      await grid.selectCellByApi(3, 0);
      await page.keyboard.press('=');
      await expect(grid.editorInput).toBeFocused();
      await expect(grid.cell(row, col).locator('a[href]')).toHaveCount(1);

      const url = page.url();

      // The browser follows a link only for a `click` whose default nobody prevented. The capture
      // listener keeps the event object, whose `defaultPrevented` is final once its dispatch ended.
      await page.evaluate(() => {
        const clicks: MouseEvent[] = [];

        (window as unknown as { linkClicks: MouseEvent[] }).linkClicks = clicks;
        window.addEventListener('click', (event) => {
          if (event.target instanceof Element && event.target.closest('a[href]')) {
            clicks.push(event);
          }
        }, true);
      });

      await grid.cell(row, col).locator('a[href]').click();
      await expect(grid.editorInput).toHaveValue(reference);

      expect(await page.evaluate(() => (window as unknown as { linkClicks: MouseEvent[] }).linkClicks
        .map(event => event.defaultPrevented))).toEqual([true]);
      expect(page.url()).toBe(url);
      expect(page.context().pages()).toHaveLength(1);
    });
  }
});

// A pick by a tap on a phone. Walkontable runs the press from `touchend`, so the claim's
// `preventDefault()` lands on a finished event, and the compatibility `mousedown` the browser fires
// after the tap would move the focus onto the cell: the next typed characters were lost and the soft
// keyboard closed. Themes: `locator.tap()` aims at the center of a cell or header label, and the
// theme's padding decides what sits there. Bundles: the file is declared as a whole, and the fixture
// loads HyperFormula externally on the plain UMD leg.
test.describe('formulaBuilder picking by a touch tap', { tag: [THEMES_TAG, BUNDLES_TAG] }, () => {
  // The phone's viewport, touch, and mobile flags without its browser type: a describe group cannot
  // switch the browser, and this block runs on the Chromium legs only (no `CROSS_BROWSER_TAG`).
  const { defaultBrowserType, ...iPhone } = devices['iPhone 13'];

  test.use(iPhone);

  let grid: FormulaBuilderPage;

  test.beforeEach(async({ page, theme, bundle }) => {
    grid = new FormulaBuilderPage(page, theme, bundle, 'default');
    await grid.goto();
    await grid.cell(3, 0).tap();
    await page.keyboard.type('=');
    await expect(grid.editorInput).toBeFocused();
  });

  test('a tap on a cell inserts its reference and keeps the editor focused for typing', async({ page }) => {
    await grid.cell(0, 1).tap();
    await expect(grid.editorInput).toHaveValue('=B1');
    await expect(grid.editorInput).toBeFocused();

    await page.keyboard.type('+1');
    await expect(grid.editorInput).toHaveValue('=B1+1');
  });

  test('a tap on a column header inserts the column reference once and keeps the editor focused', async({ page }) => {
    await grid.columnHeaderLabel('B').tap();
    await expect(grid.editorInput).toHaveValue('=B:B');
    await expect(grid.editorInput).toBeFocused();

    await page.keyboard.type('+1');
    await expect(grid.editorInput).toHaveValue('=B:B+1');
  });
});
