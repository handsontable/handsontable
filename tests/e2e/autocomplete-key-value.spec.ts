import { expect, test, THEMES_TAG } from '../fixtures/test';
import { dragFillHandle } from '../fixtures/gestures';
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
 * A column of the `autocomplete` type over the airports.
 *
 * @param {object} [extra] Settings added to the column.
 * @returns {object} The column.
 */
function airportColumn(extra: Record<string, unknown> = {}) {
  return {
    type: 'autocomplete',
    source: AIRPORT_CHOICES,
    visibleRows: AIRPORT_VISIBLE_ROWS,
    ...extra,
  };
}

/**
 * An `autocomplete` column whose `source` holds key/value entries: the list shows each entry's `value`,
 * a pick stores the whole entry, and the cell shows the `value`.
 */
test.describe('autocomplete editor with a key/value source', { tag: THEMES_TAG }, () => {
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

    // An empty cell opens the list with every entry.
    await grid.setDataAtCell(0, 0, '');
    await expect.poll(() => grid.dataAtCell(0, 0)).toBe('');

    await grid.openEditor(0, 0);

    const list = grid.combobox();

    await list.expectOpen();
    await expectListedValues(list, AIRPORT_CHOICES.map(item => item.value));
  });

  test('filters the choices list by the `value` of the source entries', async({ page }) => {
    await grid.buildGrid({
      data: AIRPORT_CHOICES.map(item => [item]),
      columns: [airportColumn()],
    });
    await grid.openEditor(0, 0);

    const list = grid.combobox();

    await list.expectOpen();
    await page.keyboard.press('ControlOrMeta+a');
    await page.keyboard.type('lo');
    await expect(list.input).toHaveValue('lo');

    // The query is deferred, so poll until the list holds the answer to the typed phrase.
    await expectListedValues(list, airportValuesContaining('lo'));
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
    test(`clears a key/value cell with strict, allowInvalid=false and allowEmpty=true on ${key}`, async({ page }) => {
      await grid.buildGrid({
        data: AIRPORT_CHOICES.map(item => [item]),
        columns: [airportColumn({ strict: true, allowInvalid: false, allowEmpty: true })],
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
    // The list opens filtered by the cell's own text, so it shrinks to that entry once the first deferred
    // query ran, and grows back to every entry only when the query of the emptied input ran. Arrow keys
    // pressed before that second query would have their highlight dropped by it. The text is selected
    // without a key: Ctrl+A queues a query of its own, which can still be waiting when the one this poll
    // sees has run.
    await expectListedValues(list, [FIRST.value]);
    await list.input.selectText();
    await page.keyboard.press('Backspace');
    await expect(list.input).toHaveValue('');
    await expectListedValues(list, AIRPORT_CHOICES.map(item => item.value));

    await page.keyboard.press('ArrowDown');
    await page.keyboard.press('ArrowDown');
    await expect.poll(() => list.highlightedOption()).toBe(SECOND.value);

    await page.keyboard.press('Enter');
    await list.expectClosed();
    // A closed editor stays in the DOM, so the editor's own state says it committed.
    await expect.poll(() => grid.isEditorOpened()).toBe(false);

    await expect.poll(() => grid.sourceDataAtCell(0, 0)).toEqual(SECOND);
  });

  test('autofills key/value cells with the source entry', async({ page }) => {
    await grid.buildGrid({
      data: [[FIRST], [null], [null]],
      columns: [airportColumn()],
      fillHandle: true,
    });
    await grid.selectCell(0, 0);
    await dragFillHandle(page, grid.fillHandle(), grid.cell(2, 0));

    for (const row of [0, 1, 2]) {
      await expect.poll(() => grid.dataAtCell(row, 0)).toBe(FIRST.value);
      await expect.poll(() => grid.sourceDataAtCell(row, 0)).toEqual(FIRST);
    }
  });
});
