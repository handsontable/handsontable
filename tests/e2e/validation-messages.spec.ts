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
 * opened by the selection follows its cell. The cell names a copy of the message through `aria-describedby`,
 * written before the focus reaches the cell, and the focus never leaves the grid.
 *
 * Fixture data: Qty (column 0) rows 0 and 3 hold 500, and its validator passes 'Qty must be 1 to 100'.
 * Code (column 1) row 0 holds 'x', and its message comes from the `validationMessage` option with the
 * title 'Code'. Answer (column 3) is `allowInvalid: false` and passes 'Enter yes or no'. Last (column 4)
 * row 1 holds 500.
 */
const QTY_MESSAGE = 'Qty must be 1 to 100';
const QTY_READER_TEXT = /Error\. Qty must be 1 to 100$/;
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
    test.beforeEach(async() => {
      await grid.pauseClock();
    });

    test('opens the popup 250 ms after the pointer rests on an invalid cell', async({ page }) => {
      await grid.cell(0, COLUMN.qty).hover();
      await page.clock.runFor(HOVER_DELAY_MS - 50);

      await expect(grid.popup()).toBeHidden();

      await page.clock.runFor(60);

      await expect(grid.popup()).toBeVisible();
      await expect(grid.popupTitle()).toHaveText('Error');
      await expect(grid.popupMessage()).toHaveText(QTY_MESSAGE);
    });

    test('opens nothing at once on a click, opens after the hover delay while the pointer rests, and closes on leave', async({ page }) => {
      await grid.cell(0, COLUMN.qty).click();
      await expect(grid.cell(0, COLUMN.qty)).toBeFocused();

      await expect(grid.popup()).toBeHidden();

      await page.clock.runFor(HOVER_DELAY_MS + 10);

      await expect(grid.popup()).toBeVisible();
      await expect(grid.popupMessage()).toHaveText(QTY_MESSAGE);

      await page.mouse.move(5, 5);
      await page.clock.runFor(HOVER_DELAY_MS + 10);

      await expect(grid.popup()).toBeHidden();
      await expect(grid.cell(0, COLUMN.qty)).toBeFocused();
      await expect(grid.cell(0, COLUMN.qty)).not.toHaveAccessibleDescription(new RegExp(QTY_MESSAGE));
    });

    test('shows the title and the message of the `validationMessage` option', async({ page }) => {
      await grid.cell(0, COLUMN.code).hover();
      await page.clock.runFor(HOVER_DELAY_MS + 10);

      await expect(grid.popupTitle()).toHaveText('Code');
      await expect(grid.popupMessage()).toHaveText('Use three letters');
    });

    test('draws the title, the accent, the message, and the surface in the formula error popup colors', async({ page }) => {
      await grid.cell(0, COLUMN.code).hover();
      await page.clock.runFor(HOVER_DELAY_MS + 10);
      await expect(grid.popup()).toBeVisible();

      await expect(grid.popupTitle()).toHaveCSS('color', 'rgb(250, 77, 86)');
      await expect(grid.popup()).toHaveCSS('border-inline-start-color', 'rgb(250, 77, 86)');
      await expect(grid.popupMessage()).toHaveCSS('color', await grid.resolvePopupColor('var(--ht-foreground-secondary-color)'));
      await expect(grid.popup()).toHaveCSS('background-color', await grid.resolvePopupColor('var(--ht-cell-editor-background-color)'));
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

    test('follows its cell when the window scrolls, while the cell stays in view', async({ page }) => {
      await grid.cell(0, COLUMN.qty).hover();
      await page.clock.runFor(HOVER_DELAY_MS + 10);
      await expect(grid.popup()).toBeVisible();

      const before = await boxes(grid, 0, COLUMN.qty);

      await grid.scrollWindowBy(30);

      await expect(grid.popup()).toBeVisible();
      await expect.poll(async() => {
        const { popup, cell } = await boxes(grid, 0, COLUMN.qty);

        return Math.abs(popup.y - cell.y);
      }).toBeLessThanOrEqual(TOUCH);
      expect((await boxes(grid, 0, COLUMN.qty)).cell.y).toBeLessThan(before.cell.y - 20);
    });

    test('keeps a popup opened by the pointer on a window scroll that takes its cell out of view, until the pointer leaves the cell', async({ page }) => {
      await grid.cell(0, COLUMN.code).hover();
      await page.clock.runFor(HOVER_DELAY_MS + 10);
      await expect(grid.popup()).toBeVisible();

      const { cell } = await boxes(grid, 0, COLUMN.code);

      await grid.scrollWindowAndWaitForEvent(Math.ceil(cell.y + cell.height) + 4);

      expect(await grid.isCellInWindow(0, COLUMN.code)).toBe(false);
      await expect(grid.popup()).toBeVisible();
      await expect.poll(async() => {
        const tops = await grid.popupAndCellTops(0, COLUMN.code);

        return Math.abs(tops.popup - tops.cell);
      }).toBeLessThanOrEqual(TOUCH);

      await expect.poll(async() => {
        await page.clock.runFor(HOVER_DELAY_MS + 10);

        return grid.popup().isHidden();
      }).toBe(true);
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

    test('opens nothing when the API selects an invalid cell, and opens once a key moves back to it', async({ page }) => {
      await grid.selectCell(0, COLUMN.qty);
      await expect(grid.cell(0, COLUMN.qty)).toBeFocused();

      await expect(grid.popup()).toBeHidden();
      await expect(grid.cell(0, COLUMN.qty)).not.toHaveAccessibleDescription(new RegExp(QTY_MESSAGE));

      await page.keyboard.press('ArrowDown');
      await page.keyboard.press('ArrowUp');

      await expect(grid.popup()).toBeVisible();
      await expect(grid.cell(0, COLUMN.qty)).toHaveAccessibleDescription(QTY_READER_TEXT);
    });

    test('closes a popup a key opened when the API moves the selection to another invalid cell', async({ page }) => {
      await grid.selectCell(1, COLUMN.qty);
      await page.keyboard.press('ArrowUp');
      await expect(grid.popup()).toBeVisible();

      await grid.selectCell(1, COLUMN.last);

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

    test('links the cell to the message through its description only, and drops the link when the popup closes', async({ page }) => {
      await expect(grid.cell(0, COLUMN.qty)).toHaveAttribute('aria-invalid', 'true');
      await expect(grid.cell(0, COLUMN.qty)).not.toHaveAccessibleDescription(new RegExp(QTY_MESSAGE));

      await grid.selectCell(1, COLUMN.qty);
      await page.keyboard.press('ArrowUp');
      await expect(grid.popup()).toBeVisible();

      await expect(grid.cell(0, COLUMN.qty)).toHaveAccessibleDescription(QTY_READER_TEXT);
      await expect(grid.cell(0, COLUMN.qty)).toHaveAttribute('aria-invalid', 'true');
      await expect(grid.cell(0, COLUMN.qty)).not.toHaveAttribute('aria-errormessage');
      expect(await grid.messageCopyTextOf(grid.cell(0, COLUMN.qty))).toMatch(QTY_READER_TEXT);
      expect(await grid.isMessageCopyHidden(grid.cell(0, COLUMN.qty))).toBe(true);

      await page.keyboard.press('ArrowDown');

      await expect(grid.popup()).toBeHidden();
      await expect(grid.cell(0, COLUMN.qty)).not.toHaveAccessibleDescription(new RegExp(QTY_MESSAGE));
    });

    test('describes the cell before the focus reaches it, so a reader reads the message on the first visit', async({ page }) => {
      await grid.selectCell(1, COLUMN.qty);
      await expect(grid.cell(1, COLUMN.qty)).toBeFocused();
      await grid.recordDescriptionsOnFocus();

      await page.keyboard.press('ArrowUp');
      await expect(grid.cell(0, COLUMN.qty)).toBeFocused();
      await expect(grid.popup()).toBeVisible();

      const arrivals = (await grid.descriptionsOnFocus()).filter(entry => entry.testId === `cell-0-${COLUMN.qty}`);

      expect(arrivals).toHaveLength(1);
      expect(arrivals[0].descriptions.at(-1)).toMatch(QTY_READER_TEXT);
    });

    test('opens on the inline end of the cell, top aligned', async({ page }) => {
      await grid.selectCell(1, COLUMN.qty);
      await page.keyboard.press('ArrowUp');
      await expect(grid.popup()).toBeVisible();

      const { popup, cell } = await boxes(grid, 0, COLUMN.qty);

      expect(Math.abs(popup.x - (cell.x + cell.width))).toBeLessThanOrEqual(TOUCH);
      expect(Math.abs(popup.y - cell.y)).toBeLessThanOrEqual(TOUCH);
    });

    test('stays at the inline end past the grid\'s edge, and flips to the inline start at the window\'s edge', async({ page }) => {
      await grid.selectCell(2, COLUMN.last);
      await page.keyboard.press('ArrowUp');
      await expect(grid.popup()).toBeVisible();

      const beside = await boxes(grid, 1, COLUMN.last);

      expect(Math.abs(beside.popup.x - (beside.cell.x + beside.cell.width))).toBeLessThanOrEqual(TOUCH);

      await page.setViewportSize({
        width: Math.ceil(beside.cell.x + beside.cell.width + (beside.popup.width / 2)),
        height: page.viewportSize()!.height,
      });

      await expect.poll(async() => {
        const { popup, cell } = await boxes(grid, 1, COLUMN.last);

        return Math.abs(popup.x + popup.width - cell.x);
      }).toBeLessThanOrEqual(TOUCH);
    });

    test('places the popup by its new text when a render changes the message', async({ page }) => {
      await grid.selectCell(2, COLUMN.last);
      await page.keyboard.press('ArrowUp');
      await expect(grid.popup()).toBeVisible();

      const short = await boxes(grid, 1, COLUMN.last);

      await page.setViewportSize({
        width: Math.ceil(short.cell.x + short.cell.width + short.popup.width + 40),
        height: page.viewportSize()!.height,
      });
      await expect.poll(async() => {
        const { popup, cell } = await boxes(grid, 1, COLUMN.last);

        return Math.abs(popup.x - (cell.x + cell.width));
      }).toBeLessThanOrEqual(TOUCH);

      const longMessage = 'Last must be a whole number from 1 to 100, with no letters, no spaces, and no decimals';

      await grid.replaceInvalidReasonAndRender(1, COLUMN.last, longMessage);
      await expect(grid.popup()).toContainText(longMessage);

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
    test('shows the message next to the editor of a rejected value, and describes the field with it', async({ page }) => {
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
      await expect(grid.textField()).toHaveAttribute('aria-invalid', 'true');
      await expect(grid.textField()).toHaveAccessibleDescription('Error. Enter yes or no');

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
      await expect(grid.textField()).not.toHaveAttribute('aria-describedby');
      expect(await grid.valueAt(0, COLUMN.answer)).toBe('yes');
    });

    test('drops the field\'s description once the corrected value is accepted', async({ page }) => {
      await grid.selectCell(0, COLUMN.answer);
      await page.keyboard.press('Enter');
      await page.keyboard.press('ControlOrMeta+A');
      await page.keyboard.type('maybe');
      await page.keyboard.press('Enter');
      await expect(grid.textField()).toHaveAccessibleDescription('Error. Enter yes or no');

      await page.keyboard.press('ControlOrMeta+A');
      await page.keyboard.type('no');
      await page.keyboard.press('Enter');

      await expect.poll(() => grid.isEditorOpened()).toBe(false);
      await expect(grid.popup()).toBeHidden();
      await expect(grid.textField()).not.toHaveAttribute('aria-describedby');
      expect(await grid.valueAt(0, COLUMN.answer)).toBe('no');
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
  ([
    ['left out', 'default'],
    ['set to `false`', 'off'],
  ] as const).forEach(([label, messages]) => {
    test(`opens no popup with the option ${label}, and the cell meta still holds the message`, async({ page, theme, bundle }) => {
      await recordAnnouncements(page);

      const grid = new ValidationMessagesPage(page, theme, bundle);

      await grid.goto({ messages });
      await grid.selectCell(1, COLUMN.qty);
      await page.keyboard.press('ArrowUp');
      await grid.cell(0, COLUMN.qty).hover();
      await page.clock.runFor(HOVER_DELAY_MS * 2);

      await expect(grid.popup()).toHaveCount(0);
      await expect(grid.cell(0, COLUMN.qty)).not.toHaveAccessibleDescription(new RegExp(QTY_MESSAGE));
      expect(await grid.invalidReason(0, COLUMN.qty)).toEqual({ reason: QTY_MESSAGE, title: undefined });
    });
  });
});

test.describe('Validation message popup, grid in a shadow root', { tag: THEMES_TAG }, () => {
  test('links the cell to an element its own tree resolves, and drops the link when the popup closes', async({ page, theme, bundle }) => {
    const grid = new ValidationMessagesPage(page, theme, bundle);

    await grid.goto({ shadow: 'on' });
    await grid.selectCell(1, COLUMN.qty);
    await page.keyboard.press('ArrowUp');
    await expect(grid.popup()).toBeVisible();

    await expect(grid.cell(0, COLUMN.qty)).toHaveAccessibleDescription(QTY_READER_TEXT);
    await expect(grid.cell(0, COLUMN.qty)).not.toHaveAttribute('aria-errormessage');

    const described = await grid.describedByTextsOf(grid.cell(0, COLUMN.qty));

    expect(described).not.toContain(null);
    expect(described.at(-1)).toMatch(QTY_READER_TEXT);
    expect(await grid.isMessageCopyHidden(grid.cell(0, COLUMN.qty))).toBe(true);

    await page.keyboard.press('ArrowDown');

    await expect(grid.popup()).toBeHidden();
    await expect(grid.cell(0, COLUMN.qty)).not.toHaveAccessibleDescription(new RegExp(QTY_MESSAGE));
  });
});

test.describe('Validation message popup, frozen first column', { tag: THEMES_TAG }, () => {
  test('links the frozen cell drawn over the master one', async({ page, theme, bundle }) => {
    const grid = new ValidationMessagesPage(page, theme, bundle);

    await grid.goto({ fixedStart: 1 });
    await grid.selectCell(1, COLUMN.qty);
    await page.keyboard.press('ArrowUp');
    await expect(grid.popup()).toBeVisible();

    await expect(grid.frozenCell(0, COLUMN.qty)).toHaveAccessibleDescription(QTY_READER_TEXT);
    expect(await grid.messageCopyTextOf(grid.frozenCell(0, COLUMN.qty))).toMatch(QTY_READER_TEXT);
    await expect(grid.cell(0, COLUMN.qty)).not.toHaveAccessibleDescription(new RegExp(QTY_MESSAGE));

    await page.keyboard.press('ArrowDown');

    await expect(grid.popup()).toBeHidden();
    await expect(grid.frozenCell(0, COLUMN.qty)).not.toHaveAccessibleDescription(new RegExp(QTY_MESSAGE));
  });
});

test.describe('Validation message popup, Tab into the grid', { tag: THEMES_TAG }, () => {
  test('Tab from a field above the grid opens the popup on the invalid first cell, at once', async({ page, theme, bundle }) => {
    const grid = new ValidationMessagesPage(page, theme, bundle);

    await grid.goto();

    const { above } = await grid.addFieldsAroundGrid();

    await above.focus();
    await grid.pauseClock();

    await page.keyboard.press('Tab');

    expect(await grid.selectedCell()).toEqual([0, COLUMN.qty]);
    await expect(grid.cell(0, COLUMN.qty)).toBeFocused();
    await expect(grid.shownPopups()).toHaveCount(1);
    await expect(grid.shownPopups()).toContainText(QTY_MESSAGE);
    await expect(grid.cell(0, COLUMN.qty)).toHaveAccessibleDescription(QTY_READER_TEXT);
  });

  test('Shift+Tab from a field below the grid opens the popup on the invalid last cell, at once', async({ page, theme, bundle }) => {
    const grid = new ValidationMessagesPage(page, theme, bundle);

    await grid.goto();
    await grid.setInvalidValue(39, COLUMN.last, 500);

    const { below } = await grid.addFieldsAroundGrid();

    await below.focus();
    await grid.pauseClock();

    await page.keyboard.press('Shift+Tab');

    expect(await grid.selectedCell()).toEqual([39, COLUMN.last]);
    await expect(grid.cell(39, COLUMN.last)).toBeFocused();
    await expect(grid.shownPopups()).toHaveCount(1);
    await expect(grid.shownPopups()).toContainText(QTY_MESSAGE);
    await expect(grid.cell(39, COLUMN.last)).toHaveAccessibleDescription(QTY_READER_TEXT);
  });
});

test.describe('Validation message popup, a key in the grid\'s own menu', { tag: THEMES_TAG }, () => {
  test('Tab in the context menu opens the popup on the cell it moves to, at once', async({ page, theme, bundle }) => {
    const grid = new ValidationMessagesPage(page, theme, bundle);

    await grid.goto({ menus: 'all' });
    await grid.cell(1, COLUMN.answer).click({ button: 'right' });
    await expect(grid.openMenu()).toBeVisible();
    await grid.pauseClock();

    await page.keyboard.press('ArrowDown');
    await page.keyboard.press('Tab');

    await expect(grid.openMenu()).toBeHidden();
    expect(await grid.selectedCell()).toEqual([1, COLUMN.last]);
    await expect(grid.shownPopups()).toHaveCount(1);
    await expect(grid.shownPopups()).toContainText(QTY_MESSAGE);
    await expect(grid.cell(1, COLUMN.last)).toHaveAccessibleDescription(QTY_READER_TEXT);
  });

  test('Shift+Tab in the column menu opens the popup on the cell it moves to, at once', async({ page, theme, bundle }) => {
    const grid = new ValidationMessagesPage(page, theme, bundle);

    await grid.goto({ menus: 'dropdown' });
    await grid.selectCell(0, COLUMN.code);
    await page.keyboard.press('Shift+Alt+ArrowDown');
    await expect(grid.openMenu()).toBeVisible();
    await grid.pauseClock();

    await page.keyboard.press('ArrowDown');
    await page.keyboard.press('Shift+Tab');

    await expect(grid.openMenu()).toBeHidden();
    expect(await grid.selectedCell()).toEqual([0, COLUMN.qty]);
    await expect(grid.shownPopups()).toHaveCount(1);
    await expect(grid.shownPopups()).toContainText(QTY_MESSAGE);
    await expect(grid.cell(0, COLUMN.qty)).toHaveAccessibleDescription(QTY_READER_TEXT);
  });
});

test.describe('Validation message popup, two grids on one page', { tag: THEMES_TAG }, () => {
  test('Escape in the second grid hides its popup and leaves the first grid\'s popup working', async({ page, theme, bundle }) => {
    const grid = new ValidationMessagesPage(page, theme, bundle);

    await grid.goto({ second: 'on' });
    await grid.selectSecondGridCell(1, COLUMN.qty);
    await page.keyboard.press('ArrowUp');

    await expect(grid.shownPopups()).toHaveCount(1);
    await expect(grid.secondGridCell(0, COLUMN.qty)).toHaveAccessibleDescription(QTY_READER_TEXT);

    await page.keyboard.press('Escape');

    await expect(grid.shownPopups()).toHaveCount(0);
    await expect(grid.secondGridCell(0, COLUMN.qty)).not.toHaveAccessibleDescription(new RegExp(QTY_MESSAGE));

    await grid.selectCell(1, COLUMN.qty);
    await page.keyboard.press('ArrowUp');

    await expect(grid.shownPopups()).toHaveCount(1);
    await expect(grid.shownPopups()).toContainText(QTY_MESSAGE);
    await expect(grid.cell(0, COLUMN.qty)).toHaveAccessibleDescription(QTY_READER_TEXT);
    await expect(grid.secondGridCell(0, COLUMN.qty)).not.toHaveAccessibleDescription(new RegExp(QTY_MESSAGE));

    await page.keyboard.press('Escape');

    await expect(grid.shownPopups()).toHaveCount(0);
  });

  test('Escape in the second grid leaves the first grid\'s popup opened by the selection', async({ page, theme, bundle }) => {
    const grid = new ValidationMessagesPage(page, theme, bundle);

    await grid.goto({ second: 'on' });
    await grid.selectCell(1, COLUMN.qty);
    await page.keyboard.press('ArrowUp');

    await expect(grid.shownPopups()).toHaveCount(1);

    await grid.selectSecondGridCell(1, COLUMN.qty);
    await page.keyboard.press('Escape');
    await expect(grid.secondGridCell(1, COLUMN.qty)).toBeVisible();

    await expect(grid.shownPopups()).toHaveCount(1);
    await expect(grid.shownPopups()).toContainText(QTY_MESSAGE);
    await expect(grid.cell(0, COLUMN.qty)).toHaveAccessibleDescription(QTY_READER_TEXT);
  });

  test('a key in the first grid that makes it select an invalid cell of the second grid opens nothing there, and a key in the second grid does', async({ page, theme, bundle }) => {
    const grid = new ValidationMessagesPage(page, theme, bundle);

    await grid.goto({ second: 'on' });
    await grid.selectCell(2, COLUMN.note);
    await grid.selectSecondGridCellOnNextSelection(0, COLUMN.qty);
    await page.keyboard.press('ArrowDown');

    await expect.poll(() => grid.secondGridSelectedCell()).toEqual([0, COLUMN.qty]);
    await expect(grid.shownPopups()).toHaveCount(0);
    await expect(grid.secondGridCell(0, COLUMN.qty)).not.toHaveAccessibleDescription(new RegExp(QTY_MESSAGE));

    await grid.selectSecondGridCell(1, COLUMN.qty);
    await page.keyboard.press('ArrowUp');

    await expect.poll(() => grid.secondGridSelectedCell()).toEqual([0, COLUMN.qty]);
    await expect(grid.shownPopups()).toHaveCount(1);
    await expect(grid.shownPopups()).toContainText(QTY_MESSAGE);
    await expect(grid.secondGridCell(0, COLUMN.qty)).toHaveAccessibleDescription(QTY_READER_TEXT);
  });

  test('Escape hides the first grid\'s popup opened by the pointer while the second grid has the keyboard', async({ page, theme, bundle }) => {
    const grid = new ValidationMessagesPage(page, theme, bundle);

    await grid.goto({ second: 'on' });
    await grid.selectSecondGridCell(1, COLUMN.qty);
    await grid.cell(0, COLUMN.qty).hover();
    await page.clock.runFor(HOVER_DELAY_MS + 10);

    await expect(grid.shownPopups()).toHaveCount(1);
    await expect(grid.cell(0, COLUMN.qty)).toHaveAccessibleDescription(QTY_READER_TEXT);

    await page.keyboard.press('Escape');

    await expect(grid.shownPopups()).toHaveCount(0);
  });
});
