import { expect, test, THEMES_TAG } from '../fixtures/test';
import { ListEditorGridPage } from '../fixtures/pages/ListEditorGridPage';
import {
  AIRPORT_CHOICES,
  AIRPORT_VIEWPORT,
  AIRPORT_VISIBLE_ROWS,
  airportValuesContaining,
  expectListedValues,
} from '../fixtures/keyValueAirports';

const FIRST = AIRPORT_CHOICES[0];
const SECOND = AIRPORT_CHOICES[1];

/**
 * A column of the `dropdown` type over the airports.
 *
 * @param {object} [extra] Settings added to the column.
 * @returns {object} The column.
 */
function airportColumn(extra: Record<string, unknown> = {}) {
  return {
    type: 'dropdown',
    source: AIRPORT_CHOICES,
    visibleRows: AIRPORT_VISIBLE_ROWS,
    ...extra,
  };
}

/**
 * A `dropdown` column whose `source` holds key/value entries: the list shows each entry's `value`,
 * a pick stores the whole entry, and the cell shows the `value`.
 */
test.describe('dropdown editor with a key/value source', { tag: THEMES_TAG }, () => {
  let grid: ListEditorGridPage;

  // Whether the whole list fits below its cell depends on the theme's row height.
  test.use({ viewport: AIRPORT_VIEWPORT });

  test.beforeEach(async({ page, theme, bundle }) => {
    grid = new ListEditorGridPage(page, theme, bundle);
    await grid.goto();
  });

  test('lists the `value` of every source entry in the choices list', async() => {
    await grid.buildGrid({
      data: AIRPORT_CHOICES.map(item => [item]),
      columns: [airportColumn()],
    });

    await grid.setDataAtCell(0, 0, '');
    await expect.poll(() => grid.dataAtCell(0, 0)).toBe('');

    await grid.openEditor(0, 0);

    const list = grid.combobox();

    await list.expectOpen();
    await expectListedValues(list, AIRPORT_CHOICES.map(item => item.value));
  });

  test('highlights the entry whose `value` the typed phrase matches', async({ page }) => {
    await grid.buildGrid({
      data: AIRPORT_CHOICES.map(item => [item]),
      columns: [airportColumn()],
    });
    await grid.openEditor(0, 0);

    const list = grid.combobox();

    await list.expectOpen();
    // The list opens on the cell's own entry, so the move to another one proves the query ran.
    await expect.poll(() => list.highlightedOption()).toBe(FIRST.value);

    await page.keyboard.press('ControlOrMeta+a');
    await page.keyboard.type('du');
    await expect(list.input).toHaveValue('du');

    await expect.poll(() => list.highlightedOption()).toBe(airportValuesContaining('du')[0]);
  });

  test('shows the `value` of the source entry as the visible cell value', async() => {
    await grid.buildGrid({
      data: AIRPORT_CHOICES.map(item => [item]),
      columns: [airportColumn()],
    });

    await expect.poll(() => grid.dataAtCell(0, 0)).toBe(FIRST.value);
    await expect.poll(() => grid.cellText(0, 0)).toBe(FIRST.value);
  });

  test('shows the `value` of the source entry in the editor input when the data holds key/value entries', async() => {
    await grid.buildGrid({
      data: AIRPORT_CHOICES.map(item => [item]),
      columns: [airportColumn()],
    });
    await grid.openEditor(0, 0);

    await grid.combobox().expectOpen();
    await expect(grid.combobox().input).toHaveValue(FIRST.value);
  });

  for (const key of ['Delete', 'Backspace']) {
    test(`clears a key/value cell with allowInvalid=false and allowEmpty=true on ${key}`, async({ page }) => {
      await grid.buildGrid({
        data: AIRPORT_CHOICES.map(item => [item]),
        columns: [airportColumn({ allowInvalid: false, allowEmpty: true })],
      });

      await expect.poll(() => grid.dataAtCell(0, 0)).toBe(FIRST.value);

      await grid.selectCell(0, 0);
      await page.keyboard.press(key);

      await expect.poll(() => grid.dataAtCell(0, 0)).toBeNull();
    });
  }

  test('saves the whole source entry when the data holds key/value entries', async({ page }) => {
    await grid.buildGrid({
      data: AIRPORT_CHOICES.map(item => [item]),
      columns: [airportColumn()],
    });
    await grid.openEditor(0, 0);

    const list = grid.combobox();

    await list.expectOpen();
    // The list always holds every entry, so only the highlight shows the deferred query of the emptied
    // input: it moves from the cell's own entry to nothing. Arrow keys pressed before that query runs
    // would have their highlight dropped by it. The text is selected without a key: Ctrl+A queues a query
    // of its own, which can still be waiting when the one this poll sees has run.
    await expect.poll(() => list.highlightedOption()).toBe(FIRST.value);
    await list.input.selectText();
    await page.keyboard.press('Backspace');
    await expect(list.input).toHaveValue('');
    await expect.poll(() => list.highlightedOption()).toBeNull();

    await page.keyboard.press('ArrowDown');
    await page.keyboard.press('ArrowDown');
    await expect.poll(() => list.highlightedOption()).toBe(SECOND.value);

    await page.keyboard.press('Enter');
    await list.expectClosed();
    // A closed editor stays in the DOM, so the editor's own state says it committed.
    await expect.poll(() => grid.isEditorOpened()).toBe(false);

    await expect.poll(() => grid.sourceDataAtCell(0, 0)).toEqual(SECOND);
  });
});
