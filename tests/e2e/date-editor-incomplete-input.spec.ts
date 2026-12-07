import { test, expect, CROSS_BROWSER_TAG } from '../fixtures/test';
import { DateEditorPage } from '../fixtures/pages/DateEditorPage';
import { assertiveAnnouncements, politeAnnouncements, recordAnnouncements, settleAnnouncements } from '../fixtures/announcements';

/**
 * A native `<input type="date">` reports `''` whenever its content is incomplete, which is
 * indistinguishable from a cleared input by its value alone. The date editor must not commit that
 * `''` as a request to clear the cell: an incomplete entry keeps the cell's date, and only a
 * deliberate clear erases it.
 *
 * Columns of the fixture, all `date` columns: 1 has `allowInvalid: false`, 2 adds `allowEmpty: false`,
 * and 3 has `allowEmpty: false` with the default `allowInvalid`. Column 6 is an `intl-date` column, and
 * `?validator=later` adds column 7, a `date` column whose validator answers later. Row 0 holds 2024-06-10,
 * row 1 holds 2024-01-05, and row 2 is empty.
 */
test.describe('the date editor and an incomplete date', { tag: CROSS_BROWSER_TAG }, () => {
  let grid: DateEditorPage;

  test.beforeEach(async({ page, theme, bundle }) => {
    grid = new DateEditorPage(page, theme, bundle);
    await grid.goto();
  });

  test('keeps the cell\'s date when a typed digit opens the editor and Enter commits it', async({ page }) => {
    await grid.selectCell(0, 1);
    await page.keyboard.press('1');
    await expect.poll(() => grid.isEditorOpened()).toBe(true);

    // The input cannot take the character, so it holds nothing.
    await expect(grid.editorInput).toHaveValue('');

    await page.keyboard.press('Enter');

    await expect.poll(() => grid.isEditorOpened()).toBe(false);
    expect(await grid.sourceAt(0, 1)).toBe('2024-06-10');
    await expect(grid.cell(0, 1)).toHaveText('6/10/24');
  });

  test('keeps the cell\'s date when a typed letter opens the editor and another cell is clicked', async({ page }) => {
    await grid.selectCell(0, 1);
    await page.keyboard.press('a');
    await expect.poll(() => grid.isEditorOpened()).toBe(true);

    // The input cannot hold the letter, and unlike an unfinished date it reports no bad input.
    await expect(grid.editorInput).toHaveValue('');
    expect(await grid.editorInput.evaluate(input => (input as HTMLInputElement).validity.badInput)).toBe(false);

    await grid.selectCell(1, 0);

    await expect.poll(() => grid.isEditorOpened()).toBe(false);
    expect(await grid.sourceAt(0, 1)).toBe('2024-06-10');
    await expect(grid.cell(0, 1)).toHaveText('6/10/24');
  });

  test('keeps the cell\'s date when a typed letter opens the editor and Enter commits it', async({ page }) => {
    await grid.selectCell(0, 1);
    await page.keyboard.press('a');
    await expect.poll(() => grid.isEditorOpened()).toBe(true);

    await page.keyboard.press('Enter');

    await expect.poll(() => grid.isEditorOpened()).toBe(false);
    expect(await grid.sourceAt(0, 1)).toBe('2024-06-10');
  });

  test('keeps the cell\'s date when a typed letter opens the editor and Tab leaves it', async({ page }) => {
    await grid.selectCell(0, 1);
    await page.keyboard.press('a');
    await expect.poll(() => grid.isEditorOpened()).toBe(true);
    await page.keyboard.press('Tab');

    await expect.poll(() => grid.isEditorOpened()).toBe(false);
    expect(await grid.sourceAt(0, 1)).toBe('2024-06-10');
  });

  test('keeps the cell\'s date after a typed digit and a switch to full edit mode, without badInput', async({ page }) => {
    await grid.selectCell(0, 1);
    await page.keyboard.press('1');
    await expect.poll(() => grid.isEditorOpened()).toBe(true);

    // Firefox does not flag the empty input as bad, so only the editor's own state can tell.
    await grid.hideBadInput();
    await expect(grid.editorInput).toHaveValue('');

    // Full edit mode does not seed an input that was opened by typing.
    await grid.enableFullEditMode();
    await page.keyboard.press('Enter');

    await expect.poll(() => grid.isEditorOpened()).toBe(false);
    expect(await grid.sourceAt(0, 1)).toBe('2024-06-10');
    await expect(grid.cell(0, 1)).toHaveText('6/10/24');
  });

  test('does not carry a seeded date into the next session on the same cell', async({ page }) => {
    // Escape closes the editor without moving the selection, so the editor is not prepared again.
    await grid.openEditorWithEnter(0, 1);

    await page.keyboard.press('ArrowUp');
    await page.keyboard.press('Escape');
    await expect.poll(() => grid.isEditorOpened()).toBe(false);

    await page.keyboard.press('1');
    await expect.poll(() => grid.isEditorOpened()).toBe(true);
    await grid.hideBadInput();

    await page.keyboard.press('Enter');

    await expect.poll(() => grid.isEditorOpened()).toBe(false);
    expect(await grid.sourceAt(0, 1)).toBe('2024-06-10');
  });

  test('still clears the cell when the input is cleared on purpose', async({ page }) => {
    await grid.openEditorWithEnter(0, 1);

    await grid.editorInput.fill('');
    await page.keyboard.press('Enter');

    await expect.poll(() => grid.isEditorOpened()).toBe(false);
    expect(await grid.sourceAt(0, 1)).toBe('');
  });

  test('still commits a complete date entered into the input', async({ page }) => {
    await grid.openEditorWithEnter(0, 1);

    await grid.editorInput.fill('2021-06-15');
    await page.keyboard.press('Enter');

    await expect.poll(() => grid.isEditorOpened()).toBe(false);
    expect(await grid.sourceAt(0, 1)).toBe('2021-06-15');
    await expect(grid.cell(0, 1)).toHaveText('6/15/21');
  });
});

/**
 * Clearing one segment of the open input. Chromium only: headless Firefox does not clear a segment of the
 * open input at all, so there is no incomplete date to commit there.
 */
test.describe('the date editor and a segment cleared from the open input', () => {
  let grid: DateEditorPage;

  test.beforeEach(async({ page, theme, bundle }) => {
    grid = new DateEditorPage(page, theme, bundle);
    await grid.goto();
  });

  /**
   * Opens the editor on a cell and clears one segment of the date.
   */
  async function clearSegment(page: import('@playwright/test').Page, row: number, col: number): Promise<void> {
    await grid.openEditorWithEnter(row, col);
    await page.keyboard.press('Backspace');

    // A cleared segment makes the input report an empty value while the date is merely incomplete.
    await expect(grid.editorInput).toHaveValue('');
  }

  test('keeps the cell\'s date when Enter commits it', async({ page }) => {
    await clearSegment(page, 0, 1);
    await page.keyboard.press('Enter');

    await expect.poll(() => grid.isEditorOpened()).toBe(false);
    expect(await grid.sourceAt(0, 1)).toBe('2024-06-10');
    await expect(grid.cell(0, 1)).toHaveText('6/10/24');
  });

  test('keeps the cell\'s date when another cell is clicked', async({ page }) => {
    await clearSegment(page, 0, 1);

    // The editor closes through the selection change that the click causes.
    await grid.selectCell(1, 0);

    await expect.poll(() => grid.isEditorOpened()).toBe(false);
    expect(await grid.sourceAt(0, 1)).toBe('2024-06-10');
    await expect(grid.cell(0, 1)).toHaveText('6/10/24');
  });

  test('keeps the cell\'s date when Tab leaves the editor', async({ page }) => {
    await clearSegment(page, 0, 1);
    await page.keyboard.press('Tab');

    await expect.poll(() => grid.isEditorOpened()).toBe(false);
    expect(await grid.sourceAt(0, 1)).toBe('2024-06-10');
    await expect(grid.cell(0, 1)).toHaveText('6/10/24');
  });

  test('keeps every selected cell\'s date when Ctrl+Enter would fill the selection', async({ page }) => {
    await grid.selectCell(0, 1);
    await page.keyboard.press('Shift+ArrowDown');
    // Enter moves the active cell inside a range, so F2 opens the editor.
    await page.keyboard.press('F2');
    await expect.poll(() => grid.isEditorOpened()).toBe(true);
    await page.keyboard.press('Backspace');
    await expect(grid.editorInput).toHaveValue('');
    await page.keyboard.press('ControlOrMeta+Enter');

    await expect.poll(() => grid.isEditorOpened()).toBe(false);
    expect(await grid.sourceAt(0, 1)).toBe('2024-06-10');
    expect(await grid.sourceAt(1, 1)).toBe('2024-01-05');
  });

  test('still fills the selection from an empty cell whose input was left untouched', async({ page }) => {
    await grid.selectCell(2, 1);
    await page.keyboard.press('Shift+ArrowUp');
    await page.keyboard.press('F2');
    await expect.poll(() => grid.isEditorOpened()).toBe(true);
    await expect(grid.editorInput).toHaveValue('');
    await page.keyboard.press('ControlOrMeta+Enter');

    await expect.poll(() => grid.isEditorOpened()).toBe(false);
    expect(await grid.sourceAt(2, 1)).toBe('');
    expect(await grid.sourceAt(1, 1)).toBe('');
  });

  test('leaves the fill from an empty cell to the validator in a column that rejects the empty value', async({ page }) => {
    await grid.selectCell(2, 2);
    await page.keyboard.press('Shift+ArrowUp');
    await page.keyboard.press('F2');
    await expect.poll(() => grid.isEditorOpened()).toBe(true);

    // A typed digit starts a date, so the input is empty and incomplete.
    await page.keyboard.press('1');
    await expect(grid.editorInput).toHaveValue('');
    await page.keyboard.press('ControlOrMeta+Enter');

    // allowInvalid: false keeps the editor open on the value the validator rejects.
    await expect.poll(() => grid.isEditorOpened()).toBe(true);
    expect(await grid.sourceAt(1, 2)).toBe('2024-01-05');
  });

  test('keeps the editor open in a column that rejects the empty value and the invalid one', async({ page }) => {
    await clearSegment(page, 0, 2);
    await page.keyboard.press('Enter');

    // allowInvalid: false keeps the editor open on the value the validator rejects.
    await expect.poll(() => grid.isEditorOpened()).toBe(true);
    expect(await grid.sourceAt(0, 2)).toBe('2024-06-10');
  });

  test('keeps the cell\'s date in a column that rejects the empty value but allows the invalid one', async({ page }) => {
    await clearSegment(page, 0, 3);
    await page.keyboard.press('Enter');

    // With the default allowInvalid the empty value would be saved and marked invalid, erasing the date.
    await expect.poll(() => grid.isEditorOpened()).toBe(false);
    expect(await grid.sourceAt(0, 3)).toBe('2024-06-10');
    await expect(grid.cell(0, 3)).toHaveText('6/10/24');
  });
});

/**
 * The editor that drops an incomplete date tells the user so (WCAG 3.3.1): the polite live region says
 * the typed date was dropped, once the cell is read. One drop is one announcement. Escape, a complete date
 * and a deliberate clear drop nothing, an edit that changed the stored value announces nothing, and with
 * `ariaTags: false` nothing is announced.
 */
const DROPPED = 'Incomplete date discarded. Nothing was changed.';
const REJECTED = 'Invalid value. Correct it, or press Escape to cancel.';

/**
 * Reads the drop announcements from the polite region, which also gets the selection announcements. A
 * message equal to the region's last one carries a trailing no-break space, which `trim()` drops.
 */
async function dropAnnouncements(page: import('@playwright/test').Page): Promise<string[]> {
  return (await politeAnnouncements(page)).filter(message => message.trim() === DROPPED);
}

/**
 * Checks that the assertive region, kept for errors, never gets the drop.
 */
async function expectNoAssertiveDrop(page: import('@playwright/test').Page): Promise<void> {
  expect((await assertiveAnnouncements(page)).filter(message => message.trim() === DROPPED)).toEqual([]);
}

test.describe('the date editor announces an incomplete date it drops', { tag: CROSS_BROWSER_TAG }, () => {
  let grid: DateEditorPage;

  test.beforeEach(async({ page, theme, bundle }) => {
    await recordAnnouncements(page);
    grid = new DateEditorPage(page, theme, bundle);
    await grid.goto();
  });

  test('announces the drop when a typed letter opens the editor and Enter commits it', async({ page }) => {
    await grid.selectCell(0, 1);
    await page.keyboard.press('a');
    await expect.poll(() => grid.isEditorOpened()).toBe(true);
    await page.keyboard.press('Enter');
    await expect.poll(() => grid.isEditorOpened()).toBe(false);
    await settleAnnouncements(page);

    expect(await dropAnnouncements(page)).toEqual([DROPPED]);
    await expectNoAssertiveDrop(page);
    expect(await grid.sourceAt(0, 1)).toBe('2024-06-10');
  });

  test('announces the drop when Ctrl+Enter from a cell with a date keeps the selection', async({ page }) => {
    // A typed letter leaves the input unseeded with no incomplete date flagged, on every engine.
    await grid.selectCell(0, 1);
    await page.keyboard.press('Shift+ArrowDown');
    await page.keyboard.press('a');
    await expect.poll(() => grid.isEditorOpened()).toBe(true);
    await page.keyboard.press('ControlOrMeta+Enter');
    await expect.poll(() => grid.isEditorOpened()).toBe(false);
    await settleAnnouncements(page);

    expect(await dropAnnouncements(page)).toEqual([DROPPED]);
    expect(await grid.sourceAt(0, 1)).toBe('2024-06-10');
    expect(await grid.sourceAt(1, 1)).toBe('2024-01-05');
  });

  test('announces the drop when Ctrl+Enter comes before the range selection is announced', async({ page }) => {
    // The selection announcer speaks 200 ms after the last selection key, and a newer polite message within
    // 100 ms replaces a pending one. A drop announced 150 ms after Shift+ArrowDown must not be replaced.
    await grid.selectCell(0, 1);
    await page.clock.pauseAt(await page.evaluate(() => Date.now() + 1000));
    await page.keyboard.press('Shift+ArrowDown');
    await page.keyboard.press('a');
    await expect.poll(() => grid.isEditorOpened()).toBe(true);
    await page.clock.runFor(150);
    await page.keyboard.press('ControlOrMeta+Enter');
    await expect.poll(() => grid.isEditorOpened()).toBe(false);
    await settleAnnouncements(page);

    expect(await dropAnnouncements(page)).toEqual([DROPPED]);
    expect(await grid.sourceAt(0, 1)).toBe('2024-06-10');
    expect(await grid.sourceAt(1, 1)).toBe('2024-01-05');
  });

  test('announces nothing when Ctrl+Enter from an empty cell fills the selection', async({ page }) => {
    // The fill writes the empty value over the other selected cells, so "nothing was changed" would be false.
    await grid.selectCell(2, 1);
    await page.keyboard.press('Shift+ArrowUp');
    await page.keyboard.press('a');
    await expect.poll(() => grid.isEditorOpened()).toBe(true);
    await page.keyboard.press('ControlOrMeta+Enter');
    await expect.poll(() => grid.isEditorOpened()).toBe(false);
    // Runs the announcer's delay out, so a pending message is written before the next one could replace it.
    await settleAnnouncements(page);
    expect(await grid.sourceAt(1, 1)).toBe('');

    // The positive control: the same typed letter on a cell with a date is announced.
    await grid.selectCell(0, 1);
    await page.keyboard.press('a');
    await expect.poll(() => grid.isEditorOpened()).toBe(true);
    await page.keyboard.press('Enter');
    await expect.poll(() => grid.isEditorOpened()).toBe(false);
    await settleAnnouncements(page);

    expect(await dropAnnouncements(page)).toEqual([DROPPED]);
  });
});

/**
 * A partly typed date in the open input. Chromium only, like the segment cases above: headless Firefox
 * reports no incomplete date for a partly typed one.
 */
test.describe('the date editor announces a partly typed date it drops', () => {
  let grid: DateEditorPage;

  test.beforeEach(async({ page, theme, bundle }) => {
    await recordAnnouncements(page);
    grid = new DateEditorPage(page, theme, bundle);
    await grid.goto();
  });

  /**
   * Opens the editor on a cell, clears the input, and types the start of a date.
   */
  async function typePartialDate(page: import('@playwright/test').Page, row: number, col: number): Promise<void> {
    await grid.openEditorWithEnter(row, col);
    await grid.focusedInput.fill('');
    await page.keyboard.type('01');

    await expect(grid.focusedInput).toHaveValue('');
    expect(await grid.focusedInput.evaluate(input => (input as HTMLInputElement).validity.badInput)).toBe(true);
  }

  /**
   * Leaves the editor with a key and runs the announcer's delay out.
   */
  async function leaveWith(page: import('@playwright/test').Page, key: string): Promise<void> {
    await page.keyboard.press(key);
    await expect.poll(() => grid.isEditorOpened()).toBe(false);
    await settleAnnouncements(page);
  }

  test('announces the drop when Enter commits it', async({ page }) => {
    await typePartialDate(page, 0, 1);
    await leaveWith(page, 'Enter');

    expect(await dropAnnouncements(page)).toEqual([DROPPED]);
    expect(await grid.sourceAt(0, 1)).toBe('2024-06-10');
  });

  test('announces the drop in an intl-date column', async({ page }) => {
    await typePartialDate(page, 0, 6);
    await leaveWith(page, 'Enter');

    expect(await dropAnnouncements(page)).toEqual([DROPPED]);
    expect(await grid.sourceAt(0, 6)).toBe('2024-06-10');
  });

  test('announces the drop when Tab leaves the editor', async({ page }) => {
    await typePartialDate(page, 0, 1);
    await leaveWith(page, 'Tab');

    expect(await dropAnnouncements(page)).toEqual([DROPPED]);
    expect(await grid.sourceAt(0, 1)).toBe('2024-06-10');
  });

  test('announces the drop when another cell is clicked', async({ page }) => {
    await typePartialDate(page, 0, 1);
    await grid.selectCell(1, 0);
    await expect.poll(() => grid.isEditorOpened()).toBe(false);
    await settleAnnouncements(page);

    expect(await dropAnnouncements(page)).toEqual([DROPPED]);
    expect(await grid.sourceAt(0, 1)).toBe('2024-06-10');
  });

  test('announces nothing when Escape cancels the edit', async({ page }) => {
    await typePartialDate(page, 0, 1);
    await leaveWith(page, 'Escape');

    // The drop on the next row is the positive control: it is the only announcement.
    await typePartialDate(page, 1, 1);
    await leaveWith(page, 'Enter');

    expect(await dropAnnouncements(page)).toEqual([DROPPED]);
  });

  test('announces the drop in an empty cell, which stays empty', async({ page }) => {
    await typePartialDate(page, 2, 1);
    await leaveWith(page, 'Enter');

    expect(await dropAnnouncements(page)).toEqual([DROPPED]);
    expect(await grid.sourceAt(2, 1)).toBe('');
  });

  test('announces the drop when Ctrl+Enter would fill the selection', async({ page }) => {
    await grid.selectCell(0, 1);
    await page.keyboard.press('Shift+ArrowDown');
    // Enter moves the active cell inside a range, so F2 opens the editor.
    await page.keyboard.press('F2');
    await expect.poll(() => grid.isEditorOpened()).toBe(true);
    await grid.focusedInput.fill('');
    await page.keyboard.type('01');
    await expect(grid.focusedInput).toHaveValue('');
    await leaveWith(page, 'ControlOrMeta+Enter');

    expect(await dropAnnouncements(page)).toEqual([DROPPED]);
    expect(await grid.sourceAt(0, 1)).toBe('2024-06-10');
    expect(await grid.sourceAt(1, 1)).toBe('2024-01-05');
  });

  test('announces the drop when Ctrl+Enter starts from an empty cell', async({ page }) => {
    await grid.selectCell(2, 1);
    await page.keyboard.press('Shift+ArrowUp');
    await page.keyboard.press('F2');
    await expect.poll(() => grid.isEditorOpened()).toBe(true);
    await page.keyboard.type('01');
    await expect(grid.focusedInput).toHaveValue('');
    await leaveWith(page, 'ControlOrMeta+Enter');

    expect(await dropAnnouncements(page)).toEqual([DROPPED]);
    expect(await grid.sourceAt(1, 1)).toBe('2024-01-05');
  });

  test('announces nothing for a cell whose value is not an ISO date, left untouched', async({ page }) => {
    // The date input cannot show such a value, so it opens empty, and the cell keeps its value.
    await page.evaluate(() => {
      (window as unknown as { hot: { setSourceDataAtCell: (r: number, c: number, v: unknown) => void } })
        .hot.setSourceDataAtCell(0, 6, 'June 10');
    });
    await grid.openEditorWithEnter(0, 6);
    await expect(grid.focusedInput).toHaveValue('');
    await leaveWith(page, 'Enter');
    expect(await grid.sourceAt(0, 6)).toBe('June 10');

    // The drop on the next row is the positive control: it is the only announcement.
    await typePartialDate(page, 1, 6);
    await leaveWith(page, 'Enter');

    expect(await dropAnnouncements(page)).toEqual([DROPPED]);
  });

  test('announces nothing for a complete date or a deliberate clear', async({ page }) => {
    await grid.openEditorWithEnter(0, 1);
    await grid.focusedInput.fill('2021-06-15');
    await leaveWith(page, 'Enter');
    expect(await grid.sourceAt(0, 1)).toBe('2021-06-15');

    await grid.openEditorWithEnter(1, 1);
    await grid.focusedInput.fill('');
    await leaveWith(page, 'Enter');
    expect(await grid.sourceAt(1, 1)).toBe('');

    // The drop on the intl-date column is the positive control: it is the only announcement.
    await typePartialDate(page, 0, 6);
    await leaveWith(page, 'Enter');

    expect(await dropAnnouncements(page)).toEqual([DROPPED]);
  });

  test('announces the drop and the column a header click selects', async({ page }) => {
    // The click closes the editor and selects a column: both are news to a screen reader user, so the drop
    // must not make the selection announcer stand aside.
    await typePartialDate(page, 0, 1);
    await page.locator('.ht_clone_top span.colHeader').getByText('Required', { exact: true }).click();
    await expect.poll(() => grid.isEditorOpened()).toBe(false);
    // The selection announcer waits 200 ms after the mouse release, and every write lands 100 ms later.
    await page.clock.runFor(400);
    await settleAnnouncements(page);

    expect((await politeAnnouncements(page)).map(message => message.trim()))
      .toEqual([DROPPED, 'Column Required selected']);
    expect(await grid.sourceAt(0, 1)).toBe('2024-06-10');
  });

  for (const key of ['Shift+Tab', 'Shift+Enter']) {
    test(`announces the drop when ${key} leaves the editor`, async({ page }) => {
      await typePartialDate(page, 1, 1);
      await leaveWith(page, key);

      expect(await dropAnnouncements(page)).toEqual([DROPPED]);
      expect(await grid.sourceAt(1, 1)).toBe('2024-01-05');
    });
  }

  test('announces nothing when an empty cell that held null is saved as an empty string', async({ page }) => {
    await page.evaluate(() => {
      (window as unknown as { hot: { setSourceDataAtCell: (r: number, c: number, v: unknown) => void } })
        .hot.setSourceDataAtCell(2, 1, null);
    });
    await grid.selectCell(2, 1);
    await page.keyboard.press('a');
    await expect.poll(() => grid.isEditorOpened()).toBe(true);
    await leaveWith(page, 'Enter');

    // The edit changed the stored value, so "nothing was changed" would be false.
    expect(await grid.sourceAt(2, 1)).toBe('');
    expect(await dropAnnouncements(page)).toEqual([]);

    // The positive control: the same typed letter on a cell with a date is announced.
    await grid.selectCell(0, 1);
    await page.keyboard.press('a');
    await expect.poll(() => grid.isEditorOpened()).toBe(true);
    await leaveWith(page, 'Enter');

    expect(await dropAnnouncements(page)).toEqual([DROPPED]);
  });

  test('announces nothing when a validator accepts the empty value in a column that refuses it', async({ page }) => {
    // With allowEmpty: false and allowInvalid: false the validator decides, and this one accepts the empty
    // value, so the date is erased.
    await page.evaluate(() => {
      const hot = (window as unknown as {
        hot: { setCellMetaObject: (r: number, c: number, meta: Record<string, unknown>) => void },
      }).hot;

      hot.setCellMetaObject(0, 1, {
        allowEmpty: false,
        allowInvalid: false,
        validator: (value: unknown, callback: (valid: boolean) => void) => callback(true),
      });
    });
    await typePartialDate(page, 0, 1);
    await leaveWith(page, 'Enter');
    expect(await grid.sourceAt(0, 1)).toBe('');

    // The drop on the next row is the positive control: it is the only announcement.
    await typePartialDate(page, 1, 1);
    await leaveWith(page, 'Enter');

    expect(await dropAnnouncements(page)).toEqual([DROPPED]);
  });

  test('announces nothing while a validator that answers later keeps the editor open', async({ page }) => {
    await grid.goto({ validator: 'later' });

    // The empty cell saves the empty value, which the validator rejects 300 ms later: the editor stays open
    // with the typed date, so nothing was dropped.
    await typePartialDate(page, 2, 7);
    await page.keyboard.press('Enter');
    await page.clock.runFor(400);
    await settleAnnouncements(page);

    expect(await grid.isEditorOpened()).toBe(true);
    expect(await assertiveAnnouncements(page)).toEqual([REJECTED]);
    expect(await dropAnnouncements(page)).toEqual([]);

    // The positive control: a drop on a cell with a date, which keeps it, is announced.
    await page.keyboard.press('Escape');
    await expect.poll(() => grid.isEditorOpened()).toBe(false);
    await typePartialDate(page, 0, 7);
    await leaveWith(page, 'Enter');

    expect(await assertiveAnnouncements(page)).toEqual([REJECTED]);
    expect(await dropAnnouncements(page)).toEqual([DROPPED]);
    expect(await grid.sourceAt(0, 7)).toBe('2024-06-10');
  });

  test('announces nothing with ariaTags: false', async({ page }) => {
    // The positive control: the same drop is announced while ariaTags is on.
    await typePartialDate(page, 0, 1);
    await leaveWith(page, 'Enter');
    expect(await dropAnnouncements(page)).toEqual([DROPPED]);

    // A new page load starts a new announcement log.
    await grid.goto({ aria: 'off' });

    await typePartialDate(page, 0, 1);
    await leaveWith(page, 'Enter');

    expect(await grid.sourceAt(0, 1)).toBe('2024-06-10');
    expect(await dropAnnouncements(page)).toEqual([]);
  });
});
