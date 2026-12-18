import { test, expect, CROSS_BROWSER_TAG } from '../fixtures/test';
import { ManualMoveKeyboardPage } from '../fixtures/pages/ManualMoveKeyboardPage';

const COLUMNS = ['A1', 'B1', 'C1', 'D1', 'E1', 'F1'];
const ROWS = ['A1', 'A2', 'A3', 'A4', 'A5', 'A6'];
const BLOCKED = 'Cannot move further in this direction.';
const FINISHED = 'Move finished.';
const REFUSED = 'This move is not allowed.';

/**
 * Moving columns and rows without a drag. The keyboard path is a move mode (`Ctrl`/`Cmd`+`Alt`+`G`, the arrow
 * keys, `Enter`, `Escape`); the single-pointer path is the "Move column left/right" and "Move row up/down" menu
 * items, which the default context menu lists, and the column menu lists when its items name them.
 */
test.describe('manual move without a drag', { tag: CROSS_BROWSER_TAG }, () => {
  let grid: ManualMoveKeyboardPage;

  const press = async(...keys: string[]) => {
    for (const key of keys) {
      // eslint-disable-next-line no-await-in-loop
      await grid.page.keyboard.press(key);
    }
  };

  test.beforeEach(async({ page, theme, bundle }) => {
    grid = new ManualMoveKeyboardPage(page, theme, bundle);
    await grid.goto();
  });

  test.describe('keyboard', () => {
    test('moves the column of the selected cell one place per arrow key, with the selection, in one undo step',
      async() => {
        await grid.cell(1, 1).click();
        await press('ControlOrMeta+Alt+g');

        await expect(grid.politeRegion()).toContainText('Moving the column');

        await press('ArrowRight', 'ArrowRight');

        await expect(grid.politeRegion()).toHaveText('Moved to column 4 of 6');
        expect(await grid.columnOrder()).toEqual(['A1', 'C1', 'D1', 'B1', 'E1', 'F1']);
        expect(await grid.selected()).toEqual([[1, 3, 1, 3]]);
        expect((await grid.moves()).map(move => move.finalIndex)).toEqual([2, 3]);

        await press('Enter');
        await expect(grid.politeRegion()).toHaveText(FINISHED);
        // Enter ends the move and opens no editor: the arrow keys move the selection again
        await press('ArrowRight');
        expect(await grid.selected()).toEqual([[1, 4, 1, 4]]);

        // the whole move is one undo step
        await press('ControlOrMeta+z');
        expect(await grid.columnOrder()).toEqual(COLUMNS);
        expect(await grid.isUndoAvailable()).toBe(false);
      });

    test('moves the selected row up and down', async() => {
      await grid.rowHeader(2).click();
      await press('ControlOrMeta+Alt+g');

      await expect(grid.politeRegion()).toContainText('Moving the row');

      await press('ArrowUp');

      await expect(grid.politeRegion()).toHaveText('Moved to row 2 of 6');
      expect(await grid.rowOrder()).toEqual(['A1', 'A3', 'A2', 'A4', 'A5', 'A6']);
      expect(await grid.selected()).toEqual([[1, -1, 1, 5]]);

      await press('ArrowDown', 'ArrowDown', 'Enter');

      expect(await grid.rowOrder()).toEqual(['A1', 'A2', 'A4', 'A3', 'A5', 'A6']);
    });

    test('moves a block of selected columns together', async() => {
      await grid.columnHeaderLabel(1).click();
      await grid.columnHeaderLabel(2).click({ modifiers: ['Shift'] });
      await press('ControlOrMeta+Alt+g');
      await expect(grid.politeRegion()).toContainText('Moving the columns');
      await press('ArrowRight', 'Enter');

      expect(await grid.columnOrder()).toEqual(['A1', 'D1', 'B1', 'C1', 'E1', 'F1']);
      expect(await grid.selected()).toEqual([[-1, 2, 5, 3]]);
    });

    test('selects the moved column where it was on undo and where it went on redo', async() => {
      await grid.cell(1, 1).click();
      await press('ControlOrMeta+Alt+g', 'ArrowRight', 'ArrowRight', 'Enter');
      await grid.cell(4, 5).click();

      await press('ControlOrMeta+z');
      expect(await grid.columnOrder()).toEqual(COLUMNS);
      expect(await grid.selected()).toEqual([[-1, 1, 5, 1]]);

      await press('ControlOrMeta+Shift+z');
      expect(await grid.columnOrder()).toEqual(['A1', 'C1', 'D1', 'B1', 'E1', 'F1']);
      expect(await grid.selected()).toEqual([[-1, 3, 5, 3]]);
    });

    test('marks the grid while a column or a row move runs', async() => {
      await grid.cell(1, 1).click();
      await press('ControlOrMeta+Alt+g');
      expect(await grid.isMarkedAsMoving('columns')).toBe(true);
      expect(await grid.isMarkedAsMoving('rows')).toBe(false);

      await press('Enter');
      expect(await grid.isMarkedAsMoving('columns')).toBe(false);

      await grid.rowHeader(2).click();
      await press('ControlOrMeta+Alt+g');
      expect(await grid.isMarkedAsMoving('rows')).toBe(true);

      await press('Escape');
      expect(await grid.isMarkedAsMoving('rows')).toBe(false);
    });

    test('the starting keys pressed during a move keep it running as one move', async() => {
      await grid.cell(1, 1).click();
      await press('ControlOrMeta+Alt+g', 'ArrowRight');
      await press('ControlOrMeta+Alt+g');

      await expect(grid.politeRegion()).toHaveText('Moved to column 3 of 6');

      await press('ArrowRight', 'Enter');
      expect(await grid.columnOrder()).toEqual(['A1', 'C1', 'D1', 'B1', 'E1', 'F1']);

      // still one undo step
      await press('ControlOrMeta+z');
      expect(await grid.columnOrder()).toEqual(COLUMNS);
      expect(await grid.isUndoAvailable()).toBe(false);
    });

    test('does not start on AltGr+G, which types a character on some Windows layouts', async() => {
      await grid.cell(1, 1).click();
      await grid.dispatchStartChord(true);
      await press('ArrowRight');

      expect(await grid.columnOrder()).toEqual(COLUMNS);
      expect(await grid.selected()).toEqual([[1, 2, 1, 2]]);

      // the same event without AltGr starts the move
      await grid.dispatchStartChord(false);
      await expect(grid.politeRegion()).toContainText('Moving the column');
      await press('ArrowRight', 'Enter');
      expect(await grid.columnOrder()).toEqual(['A1', 'B1', 'D1', 'C1', 'E1', 'F1']);
    });

    test('does not start when every row is selected, as no row can move', async() => {
      await grid.cell(1, 1).click();
      await press('ControlOrMeta+a');
      await press('ControlOrMeta+Alt+g');

      await expect(grid.politeRegion()).not.toContainText('Moving the');
      expect(await grid.isMarkedAsMoving('rows')).toBe(false);
    });

    test('keeps the focus where it was inside a moved range', async() => {
      await grid.cell(1, 1).click();
      // a range of three cells in column B, with the focus moved by Enter to its second cell
      await press('Shift+ArrowDown', 'Shift+ArrowDown', 'Enter');
      expect(await grid.focus()).toEqual({ row: 2, col: 1 });

      await press('ControlOrMeta+Alt+g', 'ArrowRight', 'Enter');

      expect(await grid.columnOrder()).toEqual(['A1', 'C1', 'B1', 'D1', 'E1', 'F1']);
      expect(await grid.selected()).toEqual([[1, 2, 3, 2]]);
      expect(await grid.focus()).toEqual({ row: 2, col: 2 });
    });

    test('Escape puts the block back where the move started, records no undo step and announces the cancel',
      async() => {
        await grid.cell(2, 1).click();
        await press('ControlOrMeta+Alt+g', 'ArrowRight', 'ArrowRight', 'Escape');

        await expect(grid.politeRegion()).toHaveText('Canceled.');
        expect(await grid.columnOrder()).toEqual(COLUMNS);
        expect(await grid.selected()).toEqual([[2, 1, 2, 1]]);
        expect(await grid.isUndoAvailable()).toBe(false);

        await press('ArrowRight');
        expect(await grid.selected()).toEqual([[2, 2, 2, 2]]);
      });

    test('Escape announces that the block stayed when a move hook refuses the move back', async() => {
      await grid.cell(2, 1).click();
      await press('ControlOrMeta+Alt+g', 'ArrowRight');
      await grid.vetoMoves();
      await press('Escape');

      await expect(grid.politeRegion()).toHaveText(REFUSED);
      expect(await grid.columnOrder()).toEqual(['A1', 'C1', 'B1', 'D1', 'E1', 'F1']);
      expect(await grid.isMarkedAsMoving('columns')).toBe(false);

      // the move is recorded where the block stayed
      expect(await grid.isUndoAvailable()).toBe(true);
    });

    test('a move key pressed with a modifier ends the move and does what the grid does with it', async() => {
      await grid.cell(1, 1).click();
      await grid.cell(3, 1).click({ modifiers: ['Shift'] });
      await press('ControlOrMeta+Alt+g', 'ArrowRight');
      expect(await grid.columnOrder()).toEqual(['A1', 'C1', 'B1', 'D1', 'E1', 'F1']);

      // Ctrl/Cmd+Enter fills the selection with the value of its active cell, after the move ended
      await press('ControlOrMeta+Enter');
      await expect(grid.politeRegion()).toHaveText(FINISHED);
      expect((await grid.columnValues(2)).slice(1, 4)).toEqual(['B2', 'B2', 'B2']);
      expect(await grid.isMarkedAsMoving('columns')).toBe(false);

      // the arrow key moves the selection, not the column
      await press('ArrowRight');
      expect(await grid.columnOrder()).toEqual(['A1', 'C1', 'B1', 'D1', 'E1', 'F1']);

      // the fill and the move are two undo steps, in that order
      await press('ControlOrMeta+z');
      expect((await grid.columnValues(2)).slice(1, 4)).toEqual(['B2', 'B3', 'B4']);
      expect(await grid.columnOrder()).toEqual(['A1', 'C1', 'B1', 'D1', 'E1', 'F1']);
      await press('ControlOrMeta+z');
      expect(await grid.columnOrder()).toEqual(COLUMNS);
    });

    test('a write the application makes during a move ends the move, and both stay undoable', async() => {
      await grid.cell(1, 1).click();
      await press('ControlOrMeta+Alt+g', 'ArrowRight');
      await grid.writeCell(5, 5, 'X');

      await expect(grid.politeRegion()).toHaveText(FINISHED);
      expect(await grid.isMarkedAsMoving('columns')).toBe(false);

      // the write is undone first, and leaves the move in place
      await press('ControlOrMeta+z');
      expect((await grid.columnValues(5))[5]).toBe('F6');
      expect(await grid.columnOrder()).toEqual(['A1', 'C1', 'B1', 'D1', 'E1', 'F1']);

      await press('ControlOrMeta+z');
      expect(await grid.columnOrder()).toEqual(COLUMNS);
      expect(await grid.isUndoAvailable()).toBe(false);
    });

    test('an operation that writes nothing ends the move too, and the move stays undoable', async() => {
      await grid.rowHeader(1).click();
      await press('ControlOrMeta+Alt+g', 'ArrowDown');
      await grid.runEmptyBatch();

      await expect(grid.politeRegion()).toHaveText(FINISHED);
      expect(await grid.rowOrder()).toEqual(['A1', 'A3', 'A2', 'A4', 'A5', 'A6']);

      await press('ControlOrMeta+z');
      expect(await grid.rowOrder()).toEqual(ROWS);
    });

    test('the grid measuring its columns during a move does not end it', async() => {
      await grid.rebuild({ autoColumnSize: true });
      await grid.cell(1, 1).click();
      await press('ControlOrMeta+Alt+g', 'ArrowRight');
      await grid.measureColumns();

      expect(await grid.isMarkedAsMoving('columns')).toBe(true);
      await press('ArrowRight', 'Enter');
      expect(await grid.columnOrder()).toEqual(['A1', 'C1', 'D1', 'B1', 'E1', 'F1']);

      await press('ControlOrMeta+z');
      expect(await grid.columnOrder()).toEqual(COLUMNS);
      expect(await grid.isUndoAvailable()).toBe(false);
    });

    test('a move that scrolls the grid goes on, and undoes in one step', async() => {
      const columns = Array.from({ length: 30 }, (_, index) => `wide column ${index}`);

      await grid.rebuild({ data: [columns, columns], width: 300, autoColumnSize: true });
      await grid.cell(1, 1).click();
      await press('ControlOrMeta+Alt+g');

      for (let step = 1; step <= 12; step++) {
        // eslint-disable-next-line no-await-in-loop
        await press('ArrowRight');
        // each step settles, so the columns it scrolled in are measured before the next key
        // eslint-disable-next-line no-await-in-loop
        await expect(grid.politeRegion()).toHaveText(`Moved to column ${step + 2} of 30`);
      }

      expect(await grid.isMarkedAsMoving('columns')).toBe(true);
      await press('Enter');
      expect((await grid.columnOrder())[13]).toBe('wide column 1');

      await press('ControlOrMeta+z');
      expect(await grid.columnOrder()).toEqual(columns);
      expect(await grid.isUndoAvailable()).toBe(false);
    });

    test('a write a move hook makes during a step stays in the move', async() => {
      await grid.writeOnEachColumnMove();
      await grid.cell(1, 1).click();
      await press('ControlOrMeta+Alt+g', 'ArrowRight', 'ArrowRight');

      // the move keeps running after its own steps wrote
      expect(await grid.isMarkedAsMoving('columns')).toBe(true);
      await press('Enter');

      expect((await grid.columnValues(5))[5]).toBe('moved 2');

      // one undo puts back the order and the writes of its steps
      await press('ControlOrMeta+z');
      expect(await grid.columnOrder()).toEqual(COLUMNS);
      expect((await grid.columnValues(5))[5]).toBe('F6');
      expect(await grid.isUndoAvailable()).toBe(false);
    });

    test('any other key ends the move where the block is', async() => {
      await grid.cell(1, 1).click();
      await press('ControlOrMeta+Alt+g', 'ArrowRight');
      // a letter opens the editor, and Escape closes it without changing the selection
      await press('x', 'Escape', 'ArrowRight');

      expect(await grid.columnOrder()).toEqual(['A1', 'C1', 'B1', 'D1', 'E1', 'F1']);
      expect(await grid.selected()).toEqual([[1, 3, 1, 3]]);
    });

    test('announces an arrow key that cannot move the block, and fires no move hook for it', async() => {
      await grid.cell(1, 0).click();
      await press('ControlOrMeta+Alt+g', 'ArrowLeft');

      await expect(grid.politeRegion()).toHaveText(BLOCKED);
      expect(await grid.columnOrder()).toEqual(COLUMNS);
      expect(await grid.moves()).toEqual([]);

      // the move is still running
      await press('ArrowRight', 'Enter');
      expect(await grid.columnOrder()).toEqual(['B1', 'A1', 'C1', 'D1', 'E1', 'F1']);
    });

    test('does not start with a selection of several ranges', async() => {
      await grid.selectCells([[0, 2, 0, 2], [3, 4, 3, 4]]);
      await press('ControlOrMeta+Alt+g', 'ArrowRight');

      expect(await grid.columnOrder()).toEqual(COLUMNS);
      expect(await grid.moves()).toEqual([]);
      // the arrow key moved the selection instead
      expect(await grid.selected()).toEqual([[3, 5, 3, 5]]);
    });

    test('a move hook that throws ends the move, and the move stays one undo step', async({ page }) => {
      const pageErrors: string[] = [];

      page.on('pageerror', error => pageErrors.push(error.message));

      await grid.cell(1, 1).click();
      await page.keyboard.press('ControlOrMeta+Alt+g');
      await page.keyboard.press('ArrowRight');
      await grid.throwFromNextMove();
      await page.keyboard.press('ArrowRight');

      await expect.poll(() => pageErrors).toEqual(['A listener failed']);
      expect(await grid.isMarkedAsMoving('columns')).toBe(false);
      expect(await grid.columnOrder()).toEqual(['A1', 'C1', 'D1', 'B1', 'E1', 'F1']);
      // the grid draws the new order, and the selection is on the moved column
      await expect(grid.cell(0, 3)).toHaveText('B1');
      expect(await grid.selected()).toEqual([[1, 3, 1, 3]]);

      // the arrow goes back to moving the selection
      await page.keyboard.press('ArrowRight');
      expect(await grid.columnOrder()).toEqual(['A1', 'C1', 'D1', 'B1', 'E1', 'F1']);

      await page.keyboard.press('ControlOrMeta+z');
      expect(await grid.columnOrder()).toEqual(['A1', 'B1', 'C1', 'D1', 'E1', 'F1']);
      expect(await grid.isUndoAvailable()).toBe(false);

      await page.keyboard.press('ControlOrMeta+Shift+z');
      expect(await grid.columnOrder()).toEqual(['A1', 'C1', 'D1', 'B1', 'E1', 'F1']);
      expect(await grid.selectedColumns()).toEqual([3, 3]);
    });

    test('Escape announces the cancel when a move hook throws on the way back', async({ page }) => {
      const pageErrors: string[] = [];

      page.on('pageerror', error => pageErrors.push(error.message));

      await grid.cell(1, 1).click();
      await page.keyboard.press('ControlOrMeta+Alt+g');
      await page.keyboard.press('ArrowRight');
      await grid.throwFromNextMove();
      await page.keyboard.press('Escape');

      await expect.poll(() => pageErrors).toEqual(['A listener failed']);
      await expect(grid.politeRegion()).toHaveText('Canceled.');
      await expect(grid.cell(0, 1)).toHaveText('B1');
      expect(await grid.columnOrder()).toEqual(['A1', 'B1', 'C1', 'D1', 'E1', 'F1']);
      expect(await grid.isMarkedAsMoving('columns')).toBe(false);
      expect(await grid.isUndoAvailable()).toBe(false);
    });

    test('keeps the order when a move hook refuses the move', async() => {
      await grid.vetoMoves();
      await grid.cell(1, 2).click();
      await press('ControlOrMeta+Alt+g', 'ArrowLeft');

      // a hook's refusal is not an edge, so it is not announced as one
      await expect(grid.politeRegion()).toHaveText(REFUSED);
      expect(await grid.vetoedCount()).toBe(1);
      expect(await grid.columnOrder()).toEqual(COLUMNS);
      expect(await grid.selected()).toEqual([[1, 2, 1, 2]]);
    });

    test('steps over a hidden column, as a drop does', async() => {
      await grid.rebuild({ hiddenColumns: { columns: [2] } });
      await grid.cell(1, 1).click();
      await press('ControlOrMeta+Alt+g', 'ArrowRight');
      await expect(grid.politeRegion()).toHaveText('Moved to column 3 of 5');
      await press('Enter');

      // B passes the hidden C and the visible D
      expect(await grid.columnOrder()).toEqual(['A1', 'C1', 'D1', 'B1', 'E1', 'F1']);
    });

    test('steps over a hidden row, as a lower-half drop does', async() => {
      await grid.rebuild({ hiddenRows: { rows: [2] } });
      await grid.rowHeader(1).click();
      await press('ControlOrMeta+Alt+g', 'ArrowDown', 'Enter');

      // A2 passes the hidden A3 and the visible A4
      expect(await grid.rowOrder()).toEqual(['A1', 'A3', 'A4', 'A2', 'A5', 'A6']);
    });

    test('does not move a column into the frozen end columns, and still moves it the other way', async() => {
      await grid.rebuild({ fixedColumnsEnd: 2 });
      await grid.cell(1, 3).click();
      await press('ControlOrMeta+Alt+g', 'ArrowRight');

      await expect(grid.politeRegion()).toHaveText(BLOCKED);
      expect(await grid.columnOrder()).toEqual(COLUMNS);

      await press('ArrowLeft', 'Enter');
      expect(await grid.columnOrder()).toEqual(['A1', 'B1', 'D1', 'C1', 'E1', 'F1']);
    });

    test('does not move a column past the columns maxCols draws', async() => {
      await grid.rebuild({ maxCols: 4 });
      await grid.cell(1, 3).click();
      await press('ControlOrMeta+Alt+g', 'ArrowRight');

      await expect(grid.politeRegion()).toHaveText(BLOCKED);
      expect(await grid.moves()).toEqual([]);
    });

    test('moves toward the side the arrow points to in a right-to-left grid', async() => {
      await grid.rebuild({ layoutDirection: 'rtl' });
      await grid.cell(1, 1).click();
      await press('ControlOrMeta+Alt+g', 'ArrowLeft', 'Enter');

      expect(await grid.columnOrder()).toEqual(['A1', 'C1', 'B1', 'D1', 'E1', 'F1']);
    });

    test('moves the row of a focused row header in the data grid mode', async() => {
      await grid.rebuild({ navigableHeaders: true });
      await grid.cell(2, 0).click();
      await press('ArrowLeft');
      expect(await grid.focus()).toEqual({ row: 2, col: -1 });

      await press('ControlOrMeta+Alt+g', 'ArrowDown', 'Enter');

      expect(await grid.rowOrder()).toEqual(['A1', 'A2', 'A4', 'A3', 'A5', 'A6']);
      expect(await grid.focus()).toEqual({ row: 3, col: -1 });
    });

    test('keeps running through the update cycle a wrapper sends, for columns and rows', async() => {
      await grid.cell(1, 1).click();
      await press('ControlOrMeta+Alt+g');
      await grid.updateSettings({ manualColumnMove: true });
      await press('ArrowRight', 'Enter');

      expect(await grid.columnOrder()).toEqual(['A1', 'C1', 'B1', 'D1', 'E1', 'F1']);

      await grid.rowHeader(1).click();
      await press('ControlOrMeta+Alt+g');
      await grid.updateSettings({ manualRowMove: true });
      await press('ArrowDown', 'Enter');

      expect(await grid.rowOrder()).toEqual(['A1', 'A3', 'A2', 'A4', 'A5', 'A6']);
    });

    test('keeps running when a wrapper sends the data again after a step, for columns and rows', async() => {
      await grid.cell(1, 1).click();
      await press('ControlOrMeta+Alt+g', 'ArrowRight');
      await grid.resendData({ manualColumnMove: true });
      await press('ArrowRight', 'Enter');

      expect(await grid.columnOrder()).toEqual(['A1', 'C1', 'D1', 'B1', 'E1', 'F1']);

      await grid.rowHeader(1).click();
      await press('ControlOrMeta+Alt+g', 'ArrowDown');
      await grid.resendData({ manualRowMove: true });
      await press('ArrowDown', 'Enter');

      expect(await grid.rowOrder()).toEqual(['A1', 'A3', 'A4', 'A2', 'A5', 'A6']);
    });

    test('ends and records its undo step when the grid loses the selection or the keyboard', async() => {
      await grid.cell(1, 1).click();
      await press('ControlOrMeta+Alt+g', 'ArrowRight');
      await grid.deselect();

      expect(await grid.isUndoAvailable()).toBe(true);

      // another cell than the first click's, or the two clicks make a double click that opens the editor
      await grid.cell(2, 1).click();
      await press('ArrowRight');
      // the arrow moves the selection again, not the column
      expect(await grid.columnOrder()).toEqual(['A1', 'C1', 'B1', 'D1', 'E1', 'F1']);
      expect(await grid.selected()).toEqual([[2, 2, 2, 2]]);

      await grid.rowHeader(1).click();
      await press('ControlOrMeta+Alt+g', 'ArrowDown');
      await grid.unlisten();

      expect(await grid.isUndoAvailable()).toBe(true);

      // one undo puts back the row move alone
      await grid.cell(0, 0).click();
      await press('ControlOrMeta+z');
      expect(await grid.rowOrder()).toEqual(ROWS);
      expect(await grid.columnOrder()).toEqual(['A1', 'C1', 'B1', 'D1', 'E1', 'F1']);
    });

    test('ends when the plugin is turned off, and stays ended when it is turned on again', async() => {
      await grid.cell(1, 1).click();
      await press('ControlOrMeta+Alt+g');
      await expect(grid.politeRegion()).toContainText('Moving the column');
      await grid.updateSettings({ manualColumnMove: false });
      await expect(grid.politeRegion()).toHaveText(FINISHED);
      await grid.updateSettings({ manualColumnMove: true });
      await press('ArrowRight');

      expect(await grid.columnOrder()).toEqual(COLUMNS);
      expect(await grid.selected()).toEqual([[1, 2, 1, 2]]);
    });

    test('ends a row move when the row plugin is turned off', async() => {
      await grid.rowHeader(1).click();
      await press('ControlOrMeta+Alt+g');
      await expect(grid.politeRegion()).toContainText('Moving the row');
      await grid.updateSettings({ manualRowMove: false });
      await expect(grid.politeRegion()).toHaveText(FINISHED);
      await grid.updateSettings({ manualRowMove: true });
      await press('ArrowDown');

      expect(await grid.rowOrder()).toEqual(ROWS);
      expect(await grid.moves()).toEqual([]);
    });

    test('ends when the data is loaded again, for columns and rows', async() => {
      await grid.cell(1, 1).click();
      await press('ControlOrMeta+Alt+g');
      expect(await grid.isMarkedAsMoving('columns')).toBe(true);
      await grid.reloadData();
      expect(await grid.isMarkedAsMoving('columns')).toBe(false);
      await press('ArrowRight');

      expect(await grid.columnOrder()).toEqual(COLUMNS);

      await grid.rowHeader(1).click();
      await press('ControlOrMeta+Alt+g');
      expect(await grid.isMarkedAsMoving('rows')).toBe(true);
      await grid.reloadData();
      expect(await grid.isMarkedAsMoving('rows')).toBe(false);
      await press('ArrowDown');

      expect(await grid.rowOrder()).toEqual(ROWS);
      expect(await grid.moves()).toEqual([]);
    });

    test('ends when the selection changes', async() => {
      await grid.cell(1, 1).click();
      await press('ControlOrMeta+Alt+g');
      expect(await grid.isMarkedAsMoving('columns')).toBe(true);
      await grid.cell(3, 4).click();
      expect(await grid.isMarkedAsMoving('columns')).toBe(false);
      await press('ArrowRight');

      expect(await grid.columnOrder()).toEqual(COLUMNS);
      expect(await grid.selected()).toEqual([[3, 5, 3, 5]]);
    });

    test('a plugin destroyed in the middle of a move leaves the move as an undo step', async() => {
      await grid.cell(1, 1).click();
      await press('ControlOrMeta+Alt+g', 'ArrowRight');
      await grid.destroyColumnMovePlugin();

      expect(await grid.isUndoAvailable()).toBe(true);
    });

    test('a grid destroyed in the middle of a move throws nothing', async() => {
      await grid.cell(1, 1).click();
      await press('ControlOrMeta+Alt+g', 'ArrowRight');
      await grid.destroyGrid();
      await press('ArrowRight', 'Enter');

      expect(await grid.pageErrors()).toEqual([]);
    });

    test('Escape puts the block back where it started when the wrapper sends an array order during the move',
      async() => {
        await grid.rebuild({ manualColumnMove: [1, 0] });
        expect(await grid.columnOrder()).toEqual(['B1', 'A1', 'C1', 'D1', 'E1', 'F1']);

        await grid.cell(1, 2).click();
        await press('ControlOrMeta+Alt+g', 'ArrowRight');
        await grid.updateSettings({ manualColumnMove: [1, 0] });
        await press('Escape');

        expect(await grid.columnOrder()).toEqual(['B1', 'A1', 'C1', 'D1', 'E1', 'F1']);
      });
  });

  test.describe('nested rows', () => {
    const TREE = [
      'Engineering', '- Ana', '- Li', '- Tom',
      'Marketing', '- James', '- Eva',
      'Legal',
      'Sales', '- Noah',
    ];

    test.beforeEach(async() => {
      await grid.rebuild({
        data: [
          { name: 'Engineering', role: '', __children: [
            { name: 'Ana', role: 'Lead' }, { name: 'Li', role: 'Developer' }, { name: 'Tom', role: 'Tester' },
          ] },
          { name: 'Marketing', role: '', __children: [
            { name: 'James', role: 'Writer' }, { name: 'Eva', role: 'Designer' },
          ] },
          { name: 'Legal', role: '' },
          { name: 'Sales', role: '', __children: [{ name: 'Noah', role: 'Manager' }] },
        ],
        columns: [{ data: 'name' }, { data: 'role' }],
        nestedRows: true,
        height: 450,
      });
    });

    test('a row moves within its parent, into the next parent, and back, and each step says where it is', async() => {
      await grid.rowHeader(2).click();
      await press('ControlOrMeta+Alt+g');
      await expect(grid.politeRegion()).toContainText('Moving the row');

      await press('ArrowDown');
      await expect(grid.politeRegion())
        .toHaveText('Moved to row 4 of 10. Parent row 1, level 2, 3 of 3.');
      expect(await grid.tree()).toEqual([
        'Engineering', '- Ana', '- Tom', '- Li', 'Marketing', '- James', '- Eva', 'Legal', 'Sales', '- Noah',
      ]);
      expect(await grid.focusedTreeRow())
        .toEqual({ name: 'Li', level: '2', position: '3', setSize: '3' });

      await press('ArrowDown');
      await expect(grid.politeRegion())
        .toHaveText('Moved to row 5 of 10. Parent row 4, level 2, 1 of 3.');
      expect(await grid.focusedTreeRow())
        .toEqual({ name: 'Li', level: '2', position: '1', setSize: '3' });
      expect(await grid.tree()).toEqual([
        'Engineering', '- Ana', '- Tom', 'Marketing', '- Li', '- James', '- Eva', 'Legal', 'Sales', '- Noah',
      ]);
      expect(await grid.selected()).toEqual([[4, -1, 4, 1]]);

      await press('ArrowUp', 'ArrowUp');
      await expect(grid.politeRegion())
        .toHaveText('Moved to row 3 of 10. Parent row 1, level 2, 2 of 3.');
      expect(await grid.tree()).toEqual(TREE);
      expect((await grid.moves()).map(move => move.finalIndex)).toEqual([3, 4, 3, 2]);
    });

    test('the whole move is one undo step', async() => {
      await grid.rowHeader(2).click();
      await press('ControlOrMeta+Alt+g', 'ArrowDown', 'ArrowDown', 'ArrowDown', 'Enter');
      await expect(grid.politeRegion()).toHaveText(FINISHED);
      expect(await grid.tree()).toEqual([
        'Engineering', '- Ana', '- Tom', 'Marketing', '- James', '- Li', '- Eva', 'Legal', 'Sales', '- Noah',
      ]);

      await press('ControlOrMeta+z');

      expect(await grid.tree()).toEqual(TREE);
      expect(await grid.isUndoAvailable()).toBe(false);
    });

    test('a step past a top-level row without children makes it the parent', async() => {
      await grid.rowHeader(6).click();
      await press('ControlOrMeta+Alt+g', 'ArrowDown');

      await expect(grid.politeRegion()).toHaveText('Moved to row 8 of 10. Parent row 7, level 2, 1 of 1.');
      expect(await grid.tree()).toEqual([
        'Engineering', '- Ana', '- Li', '- Tom', 'Marketing', '- James', 'Legal', '- Eva', 'Sales', '- Noah',
      ]);

      await press('Escape');
      await expect(grid.politeRegion()).toHaveText('Canceled.');
      expect(await grid.tree()).toEqual(TREE);
    });

    test('a step up past a top-level row without children makes it the parent too', async() => {
      await grid.rowHeader(9).click();
      await press('ControlOrMeta+Alt+g', 'ArrowUp');

      await expect(grid.politeRegion()).toHaveText('Moved to row 9 of 10. Parent row 8, level 2, 1 of 1.');
      expect((await grid.tree()).slice(7)).toEqual(['Legal', '- Noah', 'Sales']);

      await press('Escape');
      expect(await grid.tree()).toEqual(TREE);
    });

    test('Escape puts the row back when the settings were sent again during the move', async() => {
      await grid.rowHeader(3).click();
      await press('ControlOrMeta+Alt+g', 'ArrowDown');
      // a wrapper sends the plugin options again on every render
      await grid.updateSettings({ nestedRows: true, manualRowMove: true });
      await press('ArrowDown');
      await grid.updateSettings({ nestedRows: true, manualRowMove: true });
      expect((await grid.tree()).slice(3, 7)).toEqual(['Marketing', '- James', '- Tom', '- Eva']);

      await press('Escape');

      await expect(grid.politeRegion()).toHaveText('Canceled.');
      expect(await grid.tree()).toEqual(TREE);
      expect(await grid.selected()).toEqual([[3, -1, 3, 1]]);
    });

    test('a step names a parent that is scrolled out of view by the text its header shows', async() => {
      const names = Array.from({ length: 60 }, (_, index) => `Person ${index + 1}`);

      await grid.rebuild({
        data: [{ name: 'Team', __children: names.map(name => ({ name })) }],
        columns: [{ data: 'name' }],
        rowHeaders: ['<b>R&amp;D</b>', ...names],
        nestedRows: true,
        height: 200,
      });
      await grid.selectCells([[50, 0, 50, 0]]);
      await grid.rowHeader(3).click();
      // the first header the grid still draws is not the parent's
      await expect(grid.rowHeader(0)).toContainText('Person');
      const row = (await grid.selected())![0]![0]!;

      await press('ControlOrMeta+Alt+g', 'ArrowDown');

      await expect(grid.politeRegion())
        .toHaveText(`Moved to row ${row + 2} of 61. Parent row R&D, level 2, ${row + 1} of 60.`);
    });

    test('a step skips a collapsed parent, which stays collapsed', async() => {
      await grid.collapseParent(4);
      await grid.rowHeader(3).click();
      await press('ControlOrMeta+Alt+g', 'ArrowDown');

      expect(await grid.rowOrder()).toEqual(['Engineering', 'Ana', 'Li', 'Marketing', 'Legal', 'Tom', 'Sales', 'Noah']);
      expect(await grid.tree()).toEqual([
        'Engineering', '- Ana', '- Li', 'Marketing', '- James', '- Eva', 'Legal', '- Tom', 'Sales', '- Noah',
      ]);

      await press('ArrowUp');

      expect(await grid.rowOrder()).toEqual(['Engineering', 'Ana', 'Li', 'Tom', 'Marketing', 'Legal', 'Sales', 'Noah']);
      expect(await grid.tree()).toEqual(TREE);
      expect(await grid.selected()).toEqual([[3, -1, 3, 1]]);
    });

    test('a row that steps past a trimmed row stays visible, and the trimmed row stays trimmed', async() => {
      await grid.updateSettings({ trimRows: [3] });
      await grid.markRow(1, 'marked');
      await grid.rowHeader(1).click();
      await press('ControlOrMeta+Alt+g', 'ArrowDown');

      expect(await grid.rowOrder()).toEqual([
        'Engineering', 'Li', 'Ana', 'Marketing', 'James', 'Eva', 'Legal', 'Sales', 'Noah',
      ]);
      expect((await grid.tree()).slice(0, 4)).toEqual(['Engineering', '- Li', '- Tom', '- Ana']);
      expect(await grid.markedRows()).toEqual(['Ana: marked']);
      expect(await grid.selected()).toEqual([[2, -1, 2, 1]]);

      await press('Escape');

      expect(await grid.rowOrder()).toEqual([
        'Engineering', 'Ana', 'Li', 'Marketing', 'James', 'Eva', 'Legal', 'Sales', 'Noah',
      ]);
      expect(await grid.tree()).toEqual(TREE);
      expect(await grid.markedRows()).toEqual(['Ana: marked']);
    });

    test('a step with a filter on lands next to the visible row above, never in a parent the filter hides', async() => {
      await grid.updateSettings({ filters: true });
      await grid.filterByNames(['Ana', 'Li', 'Noah']);
      expect(await grid.rowOrder()).toEqual(['Engineering', 'Ana', 'Li', 'Sales', 'Noah']);

      await grid.rowHeader(1).click();
      await press('ControlOrMeta+Alt+g', 'ArrowDown');

      await expect(grid.politeRegion()).toHaveText('Moved to row 3 of 5. Parent row 1, level 2, 2 of 2.');
      expect(await grid.rowOrder()).toEqual(['Engineering', 'Li', 'Ana', 'Sales', 'Noah']);
      expect(await grid.tree()).toEqual([
        'Engineering', '- Li', '- Ana', '- Tom', 'Marketing', '- James', '- Eva', 'Legal', 'Sales', '- Noah',
      ]);

      await press('ArrowDown');

      await expect(grid.politeRegion()).toHaveText('Moved to row 4 of 5. Parent row 3, level 2, 1 of 2.');
      expect((await grid.tree()).slice(-3)).toEqual(['Sales', '- Ana', '- Noah']);

      await press('ArrowUp');

      expect((await grid.tree()).slice(0, 4)).toEqual(['Engineering', '- Li', '- Ana', '- Tom']);

      await press('Escape');

      expect(await grid.tree()).toEqual(TREE);
    });

    test('a step ignores a hidden top-level row, which stays hidden and gets no children', async() => {
      await grid.updateSettings({ hiddenRows: { rows: [7] } });
      await grid.rowHeader(8).click();
      await press('ControlOrMeta+Alt+g', 'ArrowUp');

      // the count leaves the hidden row out
      await expect(grid.politeRegion()).toHaveText('Moved to row 8 of 9. Parent row 5, level 2, 3 of 3.');
      expect((await grid.tree()).slice(4)).toEqual(['Marketing', '- James', '- Eva', '- Noah', 'Legal', 'Sales']);
      expect(await grid.focusedTreeRow())
        .toEqual({ name: 'Noah', level: '2', position: '3', setSize: '3' });
      await expect(grid.cell(7, 0)).toHaveText('Noah');
      await expect(grid.cell(8, 0)).toHaveText('Sales');

      await press('Escape');

      await expect(grid.politeRegion()).toHaveText('Canceled.');
      expect(await grid.tree()).toEqual(TREE);
      expect(await grid.selected()).toEqual([[9, -1, 9, 1]]);
    });

    test('keeps running when a wrapper sends the data again while a parent is collapsed', async() => {
      await grid.collapseParent(8);
      await grid.rowHeader(1).click();
      await press('ControlOrMeta+Alt+g', 'ArrowDown');
      await grid.resendData({ nestedRows: true, manualRowMove: true });
      expect(await grid.isMarkedAsMoving('rows')).toBe(true);
      await press('ArrowDown');

      expect((await grid.tree()).slice(0, 4)).toEqual(['Engineering', '- Li', '- Tom', '- Ana']);

      await press('Escape');

      await expect(grid.politeRegion()).toHaveText('Canceled.');
      expect(await grid.tree()).toEqual(TREE);
    });

    test('keeps running when the settings are sent again with the row right below a collapsed parent', async() => {
      await grid.collapseParent(4);
      await grid.rowHeader(3).click();
      await press('ControlOrMeta+Alt+g', 'ArrowDown');
      expect(await grid.selected()).toEqual([[5, -1, 5, 1]]);

      await grid.updateSettings({ nestedRows: true, manualRowMove: true });

      expect(await grid.selected()).toEqual([[5, -1, 5, 1]]);
      expect(await grid.isMarkedAsMoving('rows')).toBe(true);

      await press('Escape');

      await expect(grid.politeRegion()).toHaveText('Canceled.');
      expect(await grid.tree()).toEqual(TREE);
    });

    test('one undo puts the row back when the settings were sent again during the move', async() => {
      await grid.rowHeader(1).click();
      await press('ControlOrMeta+Alt+g', 'ArrowDown');
      await grid.updateSettings({ nestedRows: true, manualRowMove: true });
      await press('Enter', 'ControlOrMeta+z');

      expect(await grid.tree()).toEqual(TREE);
    });

    test('a step that has only a collapsed parent left is blocked', async() => {
      await grid.rebuild({
        data: [
          { name: 'Engineering', __children: [{ name: 'Ana' }, { name: 'Li' }] },
          { name: 'Marketing', __children: [{ name: 'James' }] },
        ],
        columns: [{ data: 'name' }],
        nestedRows: true,
      });
      await grid.collapseParent(3);
      await grid.rowHeader(2).click();
      await press('ControlOrMeta+Alt+g', 'ArrowDown');

      await expect(grid.politeRegion()).toHaveText(BLOCKED);
      expect(await grid.moves()).toEqual([]);
    });

    test('several rows move together across parents, and stay selected', async() => {
      await grid.rowHeader(2).click();
      await grid.rowHeader(3).click({ modifiers: ['Shift'] });
      await press('ControlOrMeta+Alt+g', 'ArrowDown');

      expect(await grid.tree()).toEqual([
        'Engineering', '- Ana', 'Marketing', '- Li', '- Tom', '- James', '- Eva', 'Legal', 'Sales', '- Noah',
      ]);
      expect(await grid.selected()).toEqual([[3, -1, 4, 1]]);

      await press('Escape');

      expect(await grid.tree()).toEqual(TREE);
      expect(await grid.selected()).toEqual([[2, -1, 3, 1]]);
    });

    test('Escape puts the row back under its parent when only the parent changed, with its cell meta', async() => {
      await grid.rebuild({
        data: [
          { name: 'A', __children: [
            { name: 'A1', __children: [{ name: 'first' }, { name: 'last' }] },
            { name: 'A2' },
          ] },
        ],
        columns: [{ data: 'name' }],
        nestedRows: true,
      });
      await grid.markRow(3, 'marked');
      await grid.rowHeader(3).click();
      await press('ControlOrMeta+Alt+g', 'ArrowDown', 'ArrowUp');

      // the row is at the index it started from, one level up
      await expect(grid.politeRegion()).toHaveText('Moved to row 4 of 5. Parent row 1, level 2, 2 of 3.');
      expect(await grid.focusedTreeRow())
        .toEqual({ name: 'last', level: '2', position: '2', setSize: '3' });
      expect(await grid.tree()).toEqual(['A', '- A1', '- - first', '- last', '- A2']);

      await press('Escape');

      await expect(grid.politeRegion()).toHaveText('Canceled.');
      expect(await grid.tree()).toEqual(['A', '- A1', '- - first', '- - last', '- A2']);
      expect(await grid.markedRows()).toEqual(['last: marked']);
      expect(await grid.focusedTreeRow())
        .toEqual({ name: 'last', level: '3', position: '2', setSize: '2' });
    });

    test('Escape after steps past a collapsed parent restores the rows, their cell meta and the collapsed parent',
      async() => {
        await grid.markRow(3, 'marked');
        await grid.markRow(7, 'legal');
        await grid.collapseParent(4);
        await grid.rowHeader(3).click();
        await press('ControlOrMeta+Alt+g', 'ArrowDown', 'ArrowDown');
        expect(await grid.markedRows()).toEqual(['Legal: legal', 'Tom: marked']);

        await press('Escape');

        expect(await grid.rowOrder())
          .toEqual(['Engineering', 'Ana', 'Li', 'Tom', 'Marketing', 'Legal', 'Sales', 'Noah']);
        expect(await grid.tree()).toEqual(TREE);
        expect(await grid.markedRows()).toEqual(['Tom: marked', 'Legal: legal']);
        expect(await grid.selected()).toEqual([[3, -1, 3, 1]]);
      });

    for (const { title, row } of [
      { title: 'a parent row', row: 4 },
      { title: 'a top-level row without children', row: 7 },
    ]) {
      test(`${title} cannot move: its menu items are disabled and the keyboard move does not start`, async() => {
        await grid.rowHeader(row).click();
        await press('ControlOrMeta+Alt+g');
        expect(await grid.isMarkedAsMoving('rows')).toBe(false);
        await press('ArrowDown');
        expect(await grid.moves()).toEqual([]);

        await grid.rowHeader(row).click();
        await grid.rowHeader(row).click({ button: 'right' });
        const menu = grid.contextMenu();

        await menu.expectOpen();
        expect((await menu.itemState('Move row up')).disabled).toBe(true);
        expect((await menu.itemState('Move row down')).disabled).toBe(true);
      });
    }

    test('the menu items move a row through the tree, one undo step each', async() => {
      await grid.rowHeader(3).click();
      await grid.rowHeader(3).click({ button: 'right' });
      await grid.contextMenu().clickItem('Move row down');

      await expect(grid.politeRegion()).toHaveText('Moved to row 5 of 10. Parent row 4, level 2, 1 of 3.');
      expect(await grid.tree()).toEqual([
        'Engineering', '- Ana', '- Li', 'Marketing', '- Tom', '- James', '- Eva', 'Legal', 'Sales', '- Noah',
      ]);
      expect(await grid.selected()).toEqual([[4, -1, 4, 1]]);
      expect(await grid.focusedTreeRow())
        .toEqual({ name: 'Tom', level: '2', position: '1', setSize: '3' });

      await press('ControlOrMeta+z');
      expect(await grid.tree()).toEqual(TREE);

      await grid.rowHeader(1).click();
      await grid.rowHeader(1).click({ button: 'right' });
      const menu = grid.contextMenu();

      await menu.expectOpen();
      expect((await menu.itemState('Move row up')).disabled).toBe(true);
      expect((await menu.itemState('Move row down')).disabled).toBe(false);
    });
  });

  test.describe('menu items', () => {
    test('the default context menu moves the column of the selected cell, and disables what cannot move',
      async() => {
        await grid.cell(1, 0).click({ button: 'right' });

        const menu = grid.contextMenu();

        expect((await menu.itemState('Move column left')).disabled).toBe(true);
        await menu.clickItem('Move column right');

        expect(await grid.columnOrder()).toEqual(['B1', 'A1', 'C1', 'D1', 'E1', 'F1']);
        expect(await grid.selected()).toEqual([[1, 1, 1, 1]]);

        await press('ControlOrMeta+z');
        expect(await grid.columnOrder()).toEqual(COLUMNS);
      });

    test('a column item a move hook refuses stays enabled, and announces the refusal', async() => {
      await grid.vetoMoves();
      await grid.cell(1, 1).click({ button: 'right' });

      const menu = grid.contextMenu();

      // the hook answers only when the move runs
      expect((await menu.itemState('Move column right')).disabled).toBe(false);
      await menu.clickItem('Move column right');

      await expect(grid.politeRegion()).toHaveText(REFUSED);
      expect(await grid.vetoedCount()).toBe(1);
      expect(await grid.columnOrder()).toEqual(COLUMNS);
    });

    test('the items name the columns in the plural for a block of columns', async() => {
      await grid.columnHeaderLabel(1).click();
      await grid.columnHeaderLabel(2).click({ modifiers: ['Shift'] });
      await grid.columnHeaderLabel(2).click({ button: 'right' });

      const menu = grid.contextMenu();

      await menu.expectOpen();
      expect(await menu.itemLabels()).toEqual(expect.arrayContaining(['Move columns left', 'Move columns right']));
    });

    test('the default context menu moves a selected row, and shows no column items for it', async() => {
      await grid.rowHeader(1).click();
      await grid.rowHeader(1).click({ button: 'right' });

      const menu = grid.contextMenu();

      await menu.expectOpen();
      expect(await menu.itemLabels()).not.toContain('Move column right');
      await menu.clickItem('Move row down');

      expect(await grid.rowOrder()).toEqual(['A1', 'A3', 'A2', 'A4', 'A5', 'A6']);
    });

    test('the default column menu has no move items, and a column menu that lists them moves the column',
      async() => {
        await grid.dropdownButton(2).click();
        const defaultMenu = grid.dropdownMenu();

        await defaultMenu.expectOpen();
        expect(await defaultMenu.itemLabels()).toContain('Alignment');
        expect(await defaultMenu.itemLabels()).not.toContain('Move column left');
        await press('Escape');

        await grid.rebuild({ dropdownMenu: ['move_column_left', 'move_column_right'] });
        await grid.dropdownButton(2).click();
        await grid.dropdownMenu().clickItem('Move column left');

        expect(await grid.columnOrder()).toEqual(['A1', 'C1', 'B1', 'D1', 'E1', 'F1']);
      });

    test('the context menu moves a column with the keyboard alone, and gives the keyboard back to the grid',
      async() => {
        await grid.cell(1, 0).click();
        await press('Shift+F10');

        const menu = grid.contextMenu();

        await menu.expectOpen();
        expect((await menu.itemState('Move column left')).role).toBe('menuitem');
        expect((await menu.itemAttributes('Move column left')).ariaDisabled).toBe(true);

        // walk down to the item, which the disabled one before it does not stop
        for (let step = 0; step < 30 && await menu.highlightedItem() !== 'Move column right'; step += 1) {
          // eslint-disable-next-line no-await-in-loop
          await press('ArrowDown');
        }
        expect(await menu.highlightedItem()).toBe('Move column right');
        await press('Enter');

        await menu.expectClosed();
        expect(await grid.columnOrder()).toEqual(['B1', 'A1', 'C1', 'D1', 'E1', 'F1']);

        // the arrow keys move the selection of the grid again
        await press('ArrowDown');
        expect(await grid.selected()).toEqual([[2, 1, 2, 1]]);
      });

    test('a listener added with a later order index removes the items from the default context menu, also ' +
      'after the plugins restart or are turned off and on', async() => {
      const contextMenu = grid.contextMenu();

      // the items are there until the listener removes them
      await grid.cell(1, 1).click({ button: 'right' });
      await contextMenu.expectOpen();
      expect(await contextMenu.itemLabels()).toContain('Move column left');
      await press('Escape');
      await grid.rowHeader(2).click({ button: 'right' });
      await contextMenu.expectOpen();
      expect(await contextMenu.itemLabels()).toContain('Move row down');
      await press('Escape');

      await grid.removeMoveItemsWithHooks();
      // a wrapper sends the plugin options again on every render, which adds the plugins' listeners again
      await grid.updateSettings({ manualColumnMove: true, manualRowMove: true });
      await grid.updateSettings({ manualColumnMove: false, manualRowMove: false });
      await grid.updateSettings({ manualColumnMove: true, manualRowMove: true });

      await grid.cell(1, 1).click({ button: 'right' });
      await contextMenu.expectOpen();
      expect(await contextMenu.itemLabels()).not.toContain('Move column left');
      expect(await contextMenu.itemLabels()).toContain('Cut');
      await press('Escape');

      await grid.rowHeader(2).click({ button: 'right' });
      await contextMenu.expectOpen();
      expect(await contextMenu.itemLabels()).not.toContain('Move row down');
    });

    test('"Move column left" moves toward the left side of the screen in a right-to-left grid', async() => {
      await grid.rebuild({ layoutDirection: 'rtl' });
      await grid.cell(1, 1).click({ button: 'right' });
      await grid.contextMenu().clickItem('Move column left');

      expect(await grid.columnOrder()).toEqual(['A1', 'C1', 'B1', 'D1', 'E1', 'F1']);
    });

    test('the items are absent when the plugins are off', async() => {
      await grid.rebuild({ manualColumnMove: false, manualRowMove: false });
      await grid.cell(1, 1).click({ button: 'right' });

      const menu = grid.contextMenu();

      await menu.expectOpen();
      expect(await menu.itemLabels()).not.toContain('Move row up');
      expect(await menu.itemLabels()).not.toContain('Move column left');
      expect(await grid.rowOrder()).toEqual(ROWS);
    });
  });
});
