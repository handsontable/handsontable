import Handsontable from '../../../base';
import { registerPlugin } from '../../registry';
import { ColumnSorting } from '../columnSorting';
import { MultiColumnSorting } from '../../multiColumnSorting/multiColumnSorting';
import { ManualColumnMove } from '../../manualColumnMove/manualColumnMove';
import { TEST_LICENSE_KEY } from '../../../../test/helpers/licenseKey';

/**
 * A header drag that the drag controller cancelled (Escape, a window blur) while the button is still down must
 * not sort the column on release, also when the release lands over the pressed header.
 */
describe.each([
  ['columnSorting', ColumnSorting],
  ['multiColumnSorting', MultiColumnSorting],
])('%s and a cancelled header drag', (pluginKey, PluginClass) => {
  let container;
  let hot;

  beforeAll(() => {
    registerPlugin(PluginClass);
    registerPlugin(ManualColumnMove);
  });

  beforeEach(() => {
    container = document.createElement('div');
    document.body.appendChild(container);
    hot = new Handsontable(container, {
      data: Array.from({ length: 4 }, (_, row) => [`p${row}`, 3 - row]),
      colHeaders: true,
      manualColumnMove: true,
      [pluginKey]: true,
      licenseKey: TEST_LICENSE_KEY,
    });
  });

  afterEach(() => {
    hot?.destroy();
    hot = null;
    container.remove();
  });

  /**
   * Presses the header of a column the selection already holds, the way Walkontable reports it.
   *
   * @param {number} column The visual column.
   * @returns {HTMLElement} The pressed header label.
   */
  function pressSelectedHeader(column) {
    const label = hot.getCell(-1, column);
    const th = document.createElement('th');
    const event = new MouseEvent('mousedown', { button: 0, bubbles: true, clientX: 100, clientY: 10 });
    const coords = { row: -1, col: column };

    const pressedLabel = document.createElement('span');

    pressedLabel.className = 'colHeader';
    pressedLabel.dispatchEvent(event);
    hot.selectColumns(column);

    hot.runHooks('beforeOnCellMouseDown', event, coords, th, { row: false, column: false, cell: false });
    hot.runHooks('afterOnCellMouseDown', event, coords, th);

    return label;
  }

  /**
   * Moves the pointer past the drag tolerance.
   */
  function dragPastTolerance() {
    expect(hot._getDragController().isPressed(hot.getPlugin('manualColumnMove'))).toBe(true);

    hot.rootDocument.documentElement.dispatchEvent(new MouseEvent('mousemove', {
      bubbles: true,
      clientX: 130,
      clientY: 10,
    }));

    expect(hot._getDragController().isDragging()).toBe(true);
  }

  /**
   * Presses Escape on the document.
   */
  function pressEscape() {
    hot.rootDocument.body.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
  }

  /**
   * @returns {Array} The sort configuration of the plugin.
   */
  function sortConfig() {
    return hot.getPlugin(pluginKey).getSortConfig();
  }

  it('should not sort when the release over the pressed header reaches the hook', async() => {
    const label = pressSelectedHeader(1);

    dragPastTolerance();
    pressEscape();

    expect(hot._getDragController().isPressCancelled()).toBe(true);

    hot.runHooks('afterOnCellMouseUp', new MouseEvent('mouseup'), { row: -1, col: 1 }, null);
    label.dispatchEvent(new MouseEvent('mouseup', { bubbles: true, button: 0 }));
    await Promise.resolve();

    expect(sortConfig()).toEqual([]);
    expect(hot.getDataAtCol(0)).toEqual(['p0', 'p1', 'p2', 'p3']);
  });

  it('should not sort when only the document sees the release over the pressed header', async() => {
    const label = pressSelectedHeader(1);

    dragPastTolerance();
    pressEscape();
    label.dispatchEvent(new MouseEvent('mouseup', { bubbles: true, button: 0 }));
    await Promise.resolve();

    expect(sortConfig()).toEqual([]);
    expect(hot.getDataAtCol(0)).toEqual(['p0', 'p1', 'p2', 'p3']);
  });

  it('should still sort a header click that only the document sees', async() => {
    const label = pressSelectedHeader(1);

    label.dispatchEvent(new MouseEvent('mouseup', { bubbles: true, button: 0 }));
    await Promise.resolve();

    expect(sortConfig()).toEqual([{ column: 1, sortOrder: 'asc' }]);
  });

  it('should still sort a header click that no cancel touched', async() => {
    const label = pressSelectedHeader(1);

    hot.runHooks('afterOnCellMouseUp', new MouseEvent('mouseup'), { row: -1, col: 1 }, null);
    label.dispatchEvent(new MouseEvent('mouseup', { bubbles: true, button: 0 }));
    await Promise.resolve();

    expect(sortConfig()).toEqual([{ column: 1, sortOrder: 'asc' }]);
  });
});
