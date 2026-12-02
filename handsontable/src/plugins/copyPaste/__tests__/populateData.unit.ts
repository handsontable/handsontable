import Handsontable from '../../../index';
import { registerCellType, TextCellType } from '../../../cellTypes';
import { registerPlugin } from '../../registry';
import { CopyPaste } from '../copyPaste';
import { MergeCells } from '../../mergeCells';
import { TEST_LICENSE_KEY } from '../../../../test/helpers/licenseKey';

registerCellType(TextCellType);
registerPlugin(CopyPaste);
registerPlugin(MergeCells);

const containers: HTMLElement[] = [];

/**
 * Builds a listening 5x5 grid of empty cells.
 *
 * @param {object} [settings] Extra grid settings.
 * @returns {object} The Handsontable instance.
 */
function createGrid(settings: Record<string, unknown> = {}) {
  const container = document.createElement('div');

  document.body.appendChild(container);
  containers.push(container);

  const hot = new Handsontable(container, {
    data: Handsontable.helper.createEmptySpreadsheetData(5, 5),
    licenseKey: TEST_LICENSE_KEY,
    ...settings,
  });

  hot.listen();

  return hot;
}

/**
 * Selects a range and pastes the text into it, the way the plugin's `paste()` method does.
 *
 * @param {object} hot The Handsontable instance.
 * @param {number[]} range The selection, as `[row, column, toRow, toColumn]`.
 * @param {string} text The tab-separated text to paste.
 */
function pasteInto(hot: Handsontable, range: [number, number, number, number], text: string) {
  hot.selectCell(...range);
  (hot.getPlugin('copyPaste') as CopyPaste).paste(text);
}

/**
 * Reads every cell, with empty cells as `null`.
 *
 * @param {object} hot The Handsontable instance.
 * @returns {Array[]} The values.
 */
function values(hot: Handsontable) {
  return hot.getData().map(row => row.map(empty));
}

/**
 * Reads an empty cell as `null`, whether it holds `''` or `null`.
 *
 * @param {*} value The cell value.
 * @returns {*} The value, or `null` for an empty cell.
 */
function empty(value: unknown) {
  return value === '' ? null : value;
}

describe('CopyPaste `populateData` setting', () => {
  let hot: Handsontable;

  afterEach(() => {
    hot?.destroy();
    containers.splice(0).forEach(container => container.remove());
  });

  it('should default to `true`', () => {
    hot = createGrid({ copyPaste: true });

    expect((hot.getPlugin('copyPaste') as CopyPaste).getSetting('populateData')).toBe(true);
  });

  it('should repeat one cell over the whole selection by default', () => {
    hot = createGrid({ copyPaste: true });

    pasteInto(hot, [0, 0, 2, 2], 'x');

    expect(values(hot).slice(0, 3).map(row => row.slice(0, 3))).toEqual([
      ['x', 'x', 'x'],
      ['x', 'x', 'x'],
      ['x', 'x', 'x'],
    ]);
    expect(hot.getSelected()).toEqual([[0, 0, 2, 2]]);
  });

  it('should paste one cell once, at the top-start corner, when set to `false`', () => {
    hot = createGrid({ copyPaste: { populateData: false } });

    pasteInto(hot, [0, 0, 2, 2], 'x');

    expect(values(hot)).toEqual([
      ['x', null, null, null, null],
      [null, null, null, null, null],
      [null, null, null, null, null],
      [null, null, null, null, null],
      [null, null, null, null, null],
    ]);
    expect(hot.getSelected()).toEqual([[0, 0, 0, 0]]);
  });

  it('should start at the top-start corner of a selection made from the bottom-end corner', () => {
    hot = createGrid({ copyPaste: { populateData: false } });

    pasteInto(hot, [3, 3, 1, 1], 'x');

    expect(hot.getDataAtCell(1, 1)).toBe('x');
    expect(empty(hot.getDataAtCell(3, 3))).toBeNull();
    expect(hot.getSelected()).toEqual([[1, 1, 1, 1]]);
  });

  it('should repeat neither the rows nor the columns when set to `false`', () => {
    hot = createGrid({ copyPaste: { populateData: false } });

    // A one-row clipboard into a one-column selection: each loop on its own would repeat it.
    pasteInto(hot, [0, 0, 2, 0], 'a\tb\tc');

    expect(values(hot).slice(0, 3)).toEqual([
      ['a', 'b', 'c', null, null],
      [null, null, null, null, null],
      [null, null, null, null, null],
    ]);
    expect(hot.getSelected()).toEqual([[0, 0, 0, 2]]);
  });

  it('should paste a smaller block once when set to `false`, and repeat it by default', () => {
    hot = createGrid({ copyPaste: true });

    pasteInto(hot, [0, 0, 2, 2], 'a\tb\nc\td');

    expect(values(hot).slice(0, 3).map(row => row.slice(0, 3))).toEqual([
      ['a', 'b', 'a'],
      ['c', 'd', 'c'],
      ['a', 'b', 'a'],
    ]);

    hot.destroy();
    hot = createGrid({ copyPaste: { populateData: false } });

    pasteInto(hot, [0, 0, 2, 2], 'a\tb\nc\td');

    expect(values(hot).slice(0, 3).map(row => row.slice(0, 3))).toEqual([
      ['a', 'b', null],
      ['c', 'd', null],
      [null, null, null],
    ]);
  });

  it('should paste a clipboard bigger than the selection in full, whatever the setting', () => {
    const text = 'a\tb\tc\nd\te\tf';
    const expected = [
      ['a', 'b', 'c', null, null],
      ['d', 'e', 'f', null, null],
      [null, null, null, null, null],
      [null, null, null, null, null],
      [null, null, null, null, null],
    ];

    hot = createGrid({ copyPaste: true });
    pasteInto(hot, [0, 0, 0, 0], text);

    expect(values(hot)).toEqual(expected);

    hot.destroy();
    hot = createGrid({ copyPaste: { populateData: false } });
    pasteInto(hot, [0, 0, 0, 0], text);

    expect(values(hot)).toEqual(expected);
  });

  it('should still skip a row marked `skipRowOnPaste` when set to `false`', () => {
    hot = createGrid({
      copyPaste: { populateData: false },
      cells: (row: number) => (row === 1 ? { skipRowOnPaste: true } : {}),
    });

    pasteInto(hot, [0, 0, 3, 0], 'a\nb');

    expect(hot.getDataAtCol(0).map(empty)).toEqual(['a', null, 'b', null, null]);
  });

  it('should still skip a column marked `skipColumnOnPaste` when set to `false`', () => {
    hot = createGrid({
      copyPaste: { populateData: false },
      cells: (row: number, column: number) => (column === 1 ? { skipColumnOnPaste: true } : {}),
    });

    pasteInto(hot, [0, 0, 0, 3], 'a\tb');

    expect(values(hot)[0]).toEqual(['a', null, 'b', null, null]);
  });

  it('should unmerge a merged cell the pasted block covers in part, and select the pasted block', () => {
    hot = createGrid({
      copyPaste: { populateData: false },
      mergeCells: [{ row: 1, col: 1, rowspan: 2, colspan: 2 }],
    });

    pasteInto(hot, [0, 0, 2, 2], 'a\tb\nc\td');

    expect(values(hot).slice(0, 3).map(row => row.slice(0, 3))).toEqual([
      ['a', 'b', null],
      ['c', 'd', null],
      [null, null, null],
    ]);
    expect(hot.getCellMeta(1, 1).rowspan).toBeUndefined();
    expect(hot.getSelected()).toEqual([[0, 0, 1, 1]]);
  });

  it('should keep the merged area selected after a validated paste that covers a merged cell in part (known limit)', async() => {
    hot = createGrid({
      copyPaste: { populateData: false },
      mergeCells: [{ row: 1, col: 1, rowspan: 2, colspan: 2 }],
      columns: [{}, { validator: (value: unknown, callback: (valid: boolean) => void) => callback(true) }, {}, {}, {}],
    });

    pasteInto(hot, [0, 0, 2, 2], 'a\tb\nc\td');
    await new Promise(resolve => setTimeout(resolve, 0));

    expect(values(hot).slice(0, 3).map(row => row.slice(0, 3))).toEqual([
      ['a', 'b', null],
      ['c', 'd', null],
      [null, null, null],
    ]);
    expect(hot.getCellMeta(1, 1).rowspan).toBeUndefined();
    // The deferred selection correction runs before MergeCells unmerges, so it grows over the merge.
    expect(hot.getSelected()).toEqual([[0, 0, 2, 2]]);
  });

  it('should shift only the pasted rows down when set to `false` with `pasteMode: \'shift_down\'`', () => {
    hot = createGrid({ copyPaste: { populateData: false, pasteMode: 'shift_down' } });

    hot.setDataAtCell(0, 0, 'kept');
    pasteInto(hot, [0, 0, 2, 0], 'x');

    expect(hot.getDataAtCol(0).map(empty)).toEqual(['x', 'kept', null, null, null, null]);
  });

  it('should follow `updateSettings()` in both directions', () => {
    hot = createGrid({ copyPaste: true });

    hot.updateSettings({ copyPaste: { populateData: false } });
    pasteInto(hot, [0, 0, 1, 1], 'x');

    expect(values(hot).slice(0, 2).map(row => row.slice(0, 2))).toEqual([
      ['x', null],
      [null, null],
    ]);

    hot.updateSettings({ copyPaste: { populateData: true } });
    pasteInto(hot, [2, 2, 3, 3], 'y');

    expect(values(hot).slice(2, 4).map(row => row.slice(2, 4))).toEqual([
      ['y', 'y'],
      ['y', 'y'],
    ]);
  });
});
