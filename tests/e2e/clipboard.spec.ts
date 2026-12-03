import { randomUUID } from 'node:crypto';
import type { Page } from '@playwright/test';
import { test, expect } from '../fixtures/test';
import { GridPage } from '../fixtures/pages/GridPage';

/**
 * Real-clipboard copy/cut — migrated from the four legacy CopyPaste
 * placeholders (copy.spec.js / cut.spec.js), which were empty `xit` stubs:
 * simulated keyboard and mouse events can never drive the browser's native
 * clipboard, so the legacy env could not test this at all (DEV-2183).
 */
test.use({ permissions: ['clipboard-read', 'clipboard-write'] });

test.describe('clipboard', () => {
  let grid: GridPage;

  test.beforeEach(async ({ page, theme, bundle }) => {
    grid = new GridPage(page, theme, bundle);
    await grid.goto();
  });

  test('copies the selected cell with the keyboard shortcut', async ({ page }) => {
    await grid.selectCell(1, 1);
    await page.keyboard.press('ControlOrMeta+c');

    await expect.poll(() => grid.clipboardText()).toBe('B2');
    // Copy leaves the source cell intact.
    await grid.expectCell(1, 1, 'B2');
  });

  test('copies the selected cell through the context menu', async () => {
    await grid.selectCell(1, 1);
    await grid.openContextMenu(1, 1);
    await grid.clickContextMenuItem('Copy');

    await expect.poll(() => grid.clipboardText()).toBe('B2');
    await grid.expectCell(1, 1, 'B2');
  });

  test('cuts the selected cell with the keyboard shortcut', async ({ page }) => {
    await grid.selectCell(1, 1);
    await page.keyboard.press('ControlOrMeta+x');

    await expect.poll(() => grid.clipboardText()).toBe('B2');
    // Cut empties the source cell.
    await grid.expectCell(1, 1, '');
  });

  test('cuts the selected cell through the context menu', async () => {
    await grid.selectCell(1, 1);
    await grid.openContextMenu(1, 1);
    await grid.clickContextMenuItem('Cut');

    await expect.poll(() => grid.clipboardText()).toBe('B2');
    await grid.expectCell(1, 1, '');
  });

  /**
   * The `copy-cell-content` visual spec's flow: copy a cell, clear it and type a new value, clear the
   * cell below, and paste the copy back. Its three captures, each taken right after an action with
   * nothing asserted, were this flow's only check until DEV-3351. The copied value is unique to the run,
   * because the clipboard outlives a test (`tests/AGENTS.md`): a copy that wrote nothing could not pass
   * by pasting an earlier run's value.
   */
  test('pastes a copied cell back over the value that replaced it', async ({ page }) => {
    const copied = `copied-${randomUUID()}`;

    await grid.editCell(2, 1, copied);
    // The commit moved the selection down; come back to the cell with the keyboard rather than a
    // second click on it, which could land inside the double-click interval.
    await page.keyboard.press('ArrowUp');
    await expect.poll(() => grid.selected()).toEqual([[2, 1, 2, 1]]);
    await page.keyboard.press('ControlOrMeta+c');

    await expect.poll(() => grid.clipboardText()).toBe(copied);

    // The second capture: the cell cleared and given a new value, and the cell below cleared.
    await page.keyboard.press('Delete');
    await grid.expectCell(2, 1, '');
    await grid.typeIntoSelected('-test');
    await grid.expectCell(2, 1, '-test');
    await page.keyboard.press('Delete');
    await grid.expectCell(3, 1, '');

    // The third capture: the copy pasted back over the new value, and nowhere else.
    await page.keyboard.press('ArrowUp');
    await expect.poll(() => grid.selected()).toEqual([[2, 1, 2, 1]]);
    await page.keyboard.press('ControlOrMeta+v');

    await grid.expectCell(2, 1, copied);
    await grid.expectCell(3, 1, '');
  });

  /**
   * CopyPaste binds its clipboard listeners on the document and on the grid's own element, so
   * one Ctrl+V reaches the plugin twice on an ordinary page too, and only `#processedClipboardEvents`
   * keeps the handler running once (DEV-2795). Every other assertion in this file is a final cell
   * value under the default `overwrite` paste mode, which looks the same whether the paste ran
   * once or twice — so a broken registry would silently double-paste and nothing here would see
   * it. With `pasteMode: 'shift_down'` the same fault would insert the rows twice.
   */
  test('handles one paste exactly once', async ({ page }) => {
    await grid.selectCell(0, 0);
    await grid.writeClipboardText('x');
    await page.keyboard.press('ControlOrMeta+v');

    await grid.expectCell(0, 0, 'x');
    await expect.poll(() => grid.pasteHookCalls()).toBe(1);
  });

  /**
   * A paste into a selection larger than the clipboard repeats the clipboard over the whole
   * selection, unless the `copyPaste.populateData` option is `false`. The selection is built with
   * the keyboard and starts away from the corner, so the paste origin is the selection's own
   * top-start cell, not cell A1.
   */
  test.describe('populateData', () => {
    const selectRangeB2toC4 = async (page: Page) => {
      await grid.selectCell(1, 1);
      await page.keyboard.press('Shift+ArrowDown');
      await page.keyboard.press('Shift+ArrowDown');
      await page.keyboard.press('Shift+ArrowRight');
      await expect.poll(() => grid.selected()).toEqual([[1, 1, 3, 2]]);
    };

    test('repeats one copied cell over the whole selection by default', async ({ page }) => {
      const pasted = `filled-${randomUUID()}`;

      await selectRangeB2toC4(page);
      await grid.writeClipboardText(pasted);
      await page.keyboard.press('ControlOrMeta+v');

      await grid.expectCell(1, 1, pasted);
      await grid.expectCell(1, 2, pasted);
      await grid.expectCell(3, 1, pasted);
      await grid.expectCell(3, 2, pasted);
      await expect.poll(() => grid.selected()).toEqual([[1, 1, 3, 2]]);
    });

    test('pastes one copied cell once when set to `false`', async ({ page }) => {
      const pasted = `once-${randomUUID()}`;

      await grid.updateSettings({ copyPaste: { populateData: false } });
      await selectRangeB2toC4(page);
      await grid.writeClipboardText(pasted);
      await page.keyboard.press('ControlOrMeta+v');

      await grid.expectCell(1, 1, pasted);
      // The rest of the selection keeps its values.
      await grid.expectCell(1, 2, 'C2');
      await grid.expectCell(2, 1, 'B3');
      await grid.expectCell(3, 2, 'C4');
      await expect.poll(() => grid.selected()).toEqual([[1, 1, 1, 1]]);
    });
  });

  /**
   * A clipboard whose first row is narrower than a later one used to be cut down to the
   * first row's width, dropping the surplus cells with no warning (#7389).
   */
  test.describe('ragged clipboard', () => {
    test('pastes every column of ragged plain text', async ({ page }) => {
      // Row 1 holds one cell, row 2 holds three. "z" and "w" sat past the first row's width.
      await grid.selectCell(0, 0);
      await grid.writeClipboardText('x\ny\tz\tw');
      await page.keyboard.press('ControlOrMeta+v');

      await grid.expectCell(1, 0, 'y');
      await grid.expectCell(1, 1, 'z');
      await grid.expectCell(1, 2, 'w');
      // The short first row is padded out, so it blanks the cells it covers.
      await grid.expectCell(0, 0, 'x');
      await grid.expectCell(0, 1, '');
      // Rows the clipboard never covered keep their values.
      await grid.expectCell(2, 1, 'B3');
    });

    test('pastes every column of a ragged HTML table', async ({ page }) => {
      // The plain-text flavor is deliberately a single cell: if it were the one consumed,
      // "z" and "w" would never appear, so these assertions pin the HTML path.
      await grid.selectCell(0, 0);
      await grid.writeClipboardHtml(
        '<table><tr><td>x</td></tr><tr><td>y</td><td>z</td><td>w</td></tr></table>',
        'PLAIN-FLAVOR-ONLY'
      );
      await page.keyboard.press('ControlOrMeta+v');

      await grid.expectCell(1, 0, 'y');
      await grid.expectCell(1, 1, 'z');
      await grid.expectCell(1, 2, 'w');
      await grid.expectCell(0, 0, 'x');
      await grid.expectCell(2, 1, 'B3');
    });

    test('keeps pasting a clipboard whose first row is the widest', async ({ page }) => {
      // The reverse shape was never broken — this guards it against the fix.
      await grid.selectCell(0, 0);
      await grid.writeClipboardText('x\ty\tz\nw');
      await page.keyboard.press('ControlOrMeta+v');

      await grid.expectCell(0, 0, 'x');
      await grid.expectCell(0, 1, 'y');
      await grid.expectCell(0, 2, 'z');
      await grid.expectCell(1, 0, 'w');
      // What the padded cells actually hold is asserted in copyPaste.unit.ts - a rendered cell
      // looks the same whether it holds `null` or `undefined`.
      await grid.expectCell(2, 1, 'B3');
    });
  });
});
