import { test, expect, THEMES_TAG } from '../fixtures/test';
import { ValidationMessagesPage, COLUMN } from '../fixtures/pages/ValidationMessagesPage';
import {
  assertiveAnnouncements,
  politeAnnouncements,
  recordAnnouncements,
  settleAnnouncements,
} from '../fixtures/announcements';

/**
 * With `validationMessages` on, an invalid cell shows why it is invalid in a popup next to it. The popup
 * opens 250 ms after the pointer rests on the cell, and at once when the selection moves to it. Escape
 * hides it and the page still gets the key. A popup opened by the pointer closes on the grid's scroll; one
 * opened by the selection follows its cell. The cell names the popup through `aria-errormessage`, and the
 * focus never leaves the grid.
 *
 * Fixture data: Qty (column 0) rows 0 and 3 hold 500, and its validator passes 'Qty must be 1 to 100'.
 * Code (column 1) row 0 holds 'x', and its message comes from the `validationMessage` option with the
 * title 'Code'. Answer (column 3) is `allowInvalid: false` and passes 'Enter yes or no'. Last (column 4)
 * row 1 holds 500.
 */
const QTY_MESSAGE = 'Qty must be 1 to 100';
const REJECTED = 'Invalid value. Correct it, or press Escape to cancel.';
const HOVER_DELAY_MS = 250;
const TOUCH = 2;

/**
 * Reads a popup box and a cell box in one evaluation.
 */
async function boxes(grid: ValidationMessagesPage, row: number, col: number) {
  const popup = await grid.popup().boundingBox();
  const cell = await grid.cell(row, col).boundingBox();

  if (!popup || !cell) {
    throw new Error('The popup or the cell has no box.');
  }

  return { popup, cell };
}

test.describe('Validation message popup', { tag: THEMES_TAG }, () => {
  let grid: ValidationMessagesPage;

  test.beforeEach(async({ page, theme, bundle }) => {
    await recordAnnouncements(page);
    grid = new ValidationMessagesPage(page, theme, bundle);
    await grid.goto();
  });

  test.describe('the pointer', () => {
    test('opens the popup 250 ms after the pointer rests on an invalid cell', async({ page }) => {
      await grid.cell(0, COLUMN.qty).hover();
      await page.clock.runFor(HOVER_DELAY_MS - 50);

      await expect(grid.popup()).toBeHidden();

      await page.clock.runFor(60);

      await expect(grid.popup()).toBeVisible();
      await expect(grid.popupTitle()).toHaveText('Error');
      await expect(grid.popupMessage()).toHaveText(QTY_MESSAGE);
    });

    test('shows the title and the message of the `validationMessage` option', async({ page }) => {
      await grid.cell(0, COLUMN.code).hover();
      await page.clock.runFor(HOVER_DELAY_MS + 10);

      await expect(grid.popupTitle()).toHaveText('Code');
      await expect(grid.popupMessage()).toHaveText('Use three letters');
    });

    test('opens nothing over a valid cell', async({ page }) => {
      await grid.cell(0, COLUMN.qty).hover();
      await page.clock.runFor(HOVER_DELAY_MS + 10);
      await expect(grid.popup()).toBeVisible();

      await grid.cell(2, COLUMN.qty).hover();
      await page.clock.runFor(HOVER_DELAY_MS * 2);

      await expect(grid.popup()).toBeHidden();
    });

    test('keeps the popup open while the pointer moves onto it, and closes it once the pointer leaves', async({ page }) => {
      await grid.cell(0, COLUMN.qty).hover();
      await page.clock.runFor(HOVER_DELAY_MS + 10);
      await expect(grid.popup()).toBeVisible();

      await grid.popup().hover();
      await page.clock.runFor(HOVER_DELAY_MS * 2);

      await expect(grid.popup()).toBeVisible();

      await page.mouse.move(5, 5);
      await page.clock.runFor(HOVER_DELAY_MS + 10);

      await expect(grid.popup()).toBeHidden();
    });

    test('closes a popup opened by the pointer when the grid scrolls', async({ page }) => {
      await grid.cell(0, COLUMN.qty).hover();
      await page.clock.runFor(HOVER_DELAY_MS + 10);
      await expect(grid.popup()).toBeVisible();

      await grid.nudgeGridScroll(8);

      await expect(grid.popup()).toBeHidden();
    });
  });

  test.describe('the selection', () => {
    test('opens the popup at once when the selection moves to an invalid cell', async({ page }) => {
      await grid.selectCell(1, COLUMN.qty);
      await expect(grid.popup()).toBeHidden();

      await page.keyboard.press('ArrowUp');

      await expect(grid.popup()).toBeVisible();
      await expect(grid.popupMessage()).toHaveText(QTY_MESSAGE);

      await page.keyboard.press('ArrowDown');

      await expect(grid.popup()).toBeHidden();
    });

    test('keeps the focus in the grid and makes no announcement of its own', async({ page }) => {
      await grid.selectCell(1, COLUMN.qty);
      await settleAnnouncements(page);
      await page.keyboard.press('ArrowUp');
      await expect(grid.popup()).toBeVisible();
      await settleAnnouncements(page);

      await expect(grid.cell(0, COLUMN.qty)).toBeFocused();

      const said = [...await politeAnnouncements(page), ...await assertiveAnnouncements(page)];

      expect(said.filter(text => text.includes(QTY_MESSAGE))).toEqual([]);
    });

    test('links the cell to the popup with `aria-errormessage` and its description, and drops both when it closes', async({ page }) => {
      await expect(grid.cell(0, COLUMN.qty)).toHaveAttribute('aria-invalid', 'true');
      await expect(grid.cell(0, COLUMN.qty)).not.toHaveAttribute('aria-errormessage');
      await expect(grid.cell(0, COLUMN.qty)).not.toHaveAccessibleDescription(new RegExp(QTY_MESSAGE));

      await grid.selectCell(1, COLUMN.qty);
      await page.keyboard.press('ArrowUp');
      await expect(grid.popup()).toBeVisible();

      const id = await grid.popup().getAttribute('id');

      expect(id).toBeTruthy();
      await expect(grid.cell(0, COLUMN.qty)).toHaveAttribute('aria-errormessage', id ?? '');
      expect(await grid.errorMessageTextOf(0, COLUMN.qty)).toContain(QTY_MESSAGE);
      await expect(grid.cell(0, COLUMN.qty)).toHaveAccessibleDescription(new RegExp(QTY_MESSAGE));

      await page.keyboard.press('ArrowDown');

      await expect(grid.popup()).toBeHidden();
      await expect(grid.cell(0, COLUMN.qty)).not.toHaveAttribute('aria-errormessage');
      await expect(grid.cell(0, COLUMN.qty)).not.toHaveAccessibleDescription(new RegExp(QTY_MESSAGE));
    });

    test('opens on the inline end of the cell, top aligned', async({ page }) => {
      await grid.selectCell(1, COLUMN.qty);
      await page.keyboard.press('ArrowUp');
      await expect(grid.popup()).toBeVisible();

      const { popup, cell } = await boxes(grid, 0, COLUMN.qty);

      expect(Math.abs(popup.x - (cell.x + cell.width))).toBeLessThanOrEqual(TOUCH);
      expect(Math.abs(popup.y - cell.y)).toBeLessThanOrEqual(TOUCH);
    });

    test('flips to the inline start when the grid has no room on the inline end', async({ page }) => {
      await grid.selectCell(2, COLUMN.last);
      await page.keyboard.press('ArrowUp');
      await expect(grid.popup()).toBeVisible();

      const { popup, cell } = await boxes(grid, 1, COLUMN.last);

      expect(Math.abs(popup.x + popup.width - cell.x)).toBeLessThanOrEqual(TOUCH);
    });

    test('follows its cell when the grid scrolls, and closes once the cell leaves the view', async({ page }) => {
      await grid.selectCell(1, COLUMN.qty);
      await page.keyboard.press('ArrowDown');
      await page.keyboard.press('ArrowDown');
      await expect(grid.popup()).toBeVisible();

      await grid.nudgeGridScroll(8);

      await expect(grid.popup()).toBeVisible();
      await expect.poll(async() => {
        const { popup, cell } = await boxes(grid, 3, COLUMN.qty);

        return Math.abs(popup.y - cell.y);
      }).toBeLessThanOrEqual(TOUCH);

      await grid.scrollGridPastRow(3);

      await expect(grid.popup()).toBeHidden();
    });
  });

  test.describe('Escape', () => {
    test('hides the popup and the page still receives the key', async({ page }) => {
      await grid.selectCell(1, COLUMN.qty);
      await page.keyboard.press('ArrowUp');
      await expect(grid.popup()).toBeVisible();

      await page.keyboard.press('Escape');

      await expect(grid.popup()).toBeHidden();
      expect(await grid.pageKeys()).toContainEqual({ key: 'Escape', defaultPrevented: false });
      expect(await grid.isEditorOpened()).toBe(false);
    });

    test('keeps the popup hidden until the selection leaves the cell', async({ page }) => {
      await grid.selectCell(1, COLUMN.qty);
      await page.keyboard.press('ArrowUp');
      await page.keyboard.press('Escape');
      await expect(grid.popup()).toBeHidden();

      await grid.cell(0, COLUMN.qty).hover();
      await page.clock.runFor(HOVER_DELAY_MS * 2);

      await expect(grid.popup()).toBeHidden();

      await page.mouse.move(5, 5);
      await page.keyboard.press('ArrowDown');
      await page.keyboard.press('ArrowUp');

      await expect(grid.popup()).toBeVisible();
    });
  });

  test.describe('an open editor', () => {
    test('shows the message next to the editor of a rejected value, with one announcement', async({ page }) => {
      await grid.selectCell(0, COLUMN.answer);
      await page.keyboard.press('Enter');
      await expect(grid.textField()).toBeFocused();
      await page.keyboard.press('ControlOrMeta+A');
      await page.keyboard.type('maybe');
      await page.keyboard.press('Enter');

      await expect(grid.popup()).toBeVisible();
      await expect(grid.popupMessage()).toHaveText('Enter yes or no');
      await expect(grid.textField()).toBeFocused();
      expect(await grid.isEditorOpened()).toBe(true);

      await settleAnnouncements(page);

      expect(await assertiveAnnouncements(page)).toEqual([REJECTED]);
      expect((await politeAnnouncements(page)).filter(text => text.includes('Enter yes or no'))).toEqual([]);
    });

    test('Escape keeps its meaning in the editor: it cancels the edit and closes the popup', async({ page }) => {
      await grid.selectCell(0, COLUMN.answer);
      await page.keyboard.press('Enter');
      await page.keyboard.press('ControlOrMeta+A');
      await page.keyboard.type('maybe');
      await page.keyboard.press('Enter');
      await expect(grid.popup()).toBeVisible();

      await page.keyboard.press('Escape');

      await expect.poll(() => grid.isEditorOpened()).toBe(false);
      await expect(grid.popup()).toBeHidden();
      expect(await grid.valueAt(0, COLUMN.answer)).toBe('yes');
    });
  });
});

test.describe('Validation message popup, right to left', { tag: THEMES_TAG }, () => {
  test('opens on the inline end of the cell, which is its left side', async({ page, theme, bundle }) => {
    await recordAnnouncements(page);

    const grid = new ValidationMessagesPage(page, theme, bundle);

    await grid.goto({ direction: 'rtl' });
    await grid.selectCell(1, COLUMN.qty);
    await page.keyboard.press('ArrowUp');
    await expect(grid.popup()).toBeVisible();

    const { popup, cell } = await boxes(grid, 0, COLUMN.qty);

    expect(Math.abs(popup.x + popup.width - cell.x)).toBeLessThanOrEqual(TOUCH);
    await expect(grid.popup()).toHaveAttribute('dir', 'rtl');
  });
});

test.describe('Validation message popup, option off', { tag: THEMES_TAG }, () => {
  test('opens no popup by default, and the cell meta still holds the message', async({ page, theme, bundle }) => {
    await recordAnnouncements(page);

    const grid = new ValidationMessagesPage(page, theme, bundle);

    await grid.goto({ messages: 'off' });
    await grid.selectCell(1, COLUMN.qty);
    await page.keyboard.press('ArrowUp');
    await grid.cell(0, COLUMN.qty).hover();
    await page.clock.runFor(HOVER_DELAY_MS * 2);

    await expect(grid.popup()).toHaveCount(0);
    await expect(grid.cell(0, COLUMN.qty)).not.toHaveAttribute('aria-errormessage');
    expect(await grid.invalidReason(0, COLUMN.qty)).toEqual({ reason: QTY_MESSAGE, title: undefined });
  });
});
