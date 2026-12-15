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

    test('is off for rows while NestedRows moves them', async() => {
      // the same keys start a row move without NestedRows
      await grid.rowHeader(1).click();
      await press('ControlOrMeta+Alt+g');
      await expect(grid.politeRegion()).toContainText('Moving the row');
      await press('Escape');

      await grid.rebuild({
        data: [
          { name: 'Engineering', __children: [{ name: 'Ana García' }, { name: 'Li Wei' }] },
          { name: 'Marketing', __children: [{ name: 'James Okafor' }] },
        ],
        columns: [{ data: 'name' }],
        nestedRows: true,
      });
      await grid.rowHeader(1).click();
      await press('ControlOrMeta+Alt+g', 'ArrowDown');

      await expect(grid.politeRegion()).not.toContainText('Moving the row');
      expect(await grid.moves()).toEqual([]);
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
