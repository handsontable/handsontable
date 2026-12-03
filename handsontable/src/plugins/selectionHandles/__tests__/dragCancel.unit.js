import Handsontable from '../../../base';
import { registerPlugin } from '../../registry';
import { SelectionHandles } from '../selectionHandles';
import { TEST_LICENSE_KEY } from '../../../../test/helpers/licenseKey';

jest.mock('../../../helpers/dom/cellCoords', () => ({
  ...jest.requireActual('../../../helpers/dom/cellCoords'),
  getCellCoordsFromMousePosition: (hot, clientX, clientY) => hot._createCellCoords(Math.floor(clientY / 10), 0),
}));

/**
 * A handle drag runs on the grid's drag controller, and a cancel keeps the range as the drag left it. jsdom lays
 * nothing out, so the pointer is resolved to a cell by its vertical position: row `clientY / 10`.
 */
describe('selection handle drag cancel', () => {
  const RESIZED = [[3, 3, 4, 5]];
  let container;
  let hot;

  beforeAll(() => {
    registerPlugin(SelectionHandles);
  });

  beforeEach(() => {
    container = document.createElement('div');
    document.body.appendChild(container);
    hot = new Handsontable(container, {
      data: Array.from({ length: 10 }, () => Array.from({ length: 10 }, () => 'x')),
      licenseKey: TEST_LICENSE_KEY,
      selectionHandles: true,
      outsideClickDeselects: false,
    });
  });

  afterEach(() => {
    hot?.destroy();
    hot = null;
    container.remove();
  });

  /**
   * Dispatches a mouse event with the given pointer position on the document element.
   *
   * @param {string} type The event type.
   * @param {number} clientY The pointer's vertical position.
   */
  function mouse(type, clientY) {
    document.documentElement.dispatchEvent(
      new MouseEvent(type, { bubbles: true, cancelable: true, clientX: 0, clientY, button: 0 }),
    );
  }

  /**
   * Presses the bottom handle and drags it past the threshold.
   */
  function dragBottomHandle() {
    hot.runHooks('afterOnSelectionHandleMouseDown', new MouseEvent('mousedown', { button: 0 }), 'bottom');
    mouse('mousemove', 40);
  }

  it('should resize the range during the drag', () => {
    hot.selectCells([[3, 3, 5, 5]]);
    dragBottomHandle();

    expect(hot.getSelected()).toEqual([[3, 3, 4, 5]]);

    mouse('mousemove', 70);

    expect(hot.getSelected()).toEqual([[3, 3, 7, 5]]);
  });

  it('should keep the resized range when Escape cancels the drag', () => {
    hot.selectCells([[5, 5, 3, 3]]);
    dragBottomHandle();

    const resized = hot.getSelected();
    const highlight = hot.getSelectedRangeLast().highlight.toObject();

    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true }));

    expect(resized).toEqual(RESIZED);
    expect(hot.getSelected()).toEqual(resized);
    expect(hot.getSelectedRangeLast().highlight.toObject()).toEqual(highlight);
    expect(hot.rootElement.classList.contains('ht__resizing-selection--bottom')).toBe(false);
    expect(hot.getPlugin('selectionHandles').isDragActive()).toBe(false);

    mouse('mousemove', 90);
    mouse('mouseup', 90);

    expect(hot.getSelected()).toEqual(resized);
  });

  it('should keep the resized range when the context menu cancels the drag', () => {
    hot.selectCells([[5, 5, 3, 3]]);
    dragBottomHandle();

    const resized = hot.getSelected();
    const highlight = hot.getSelectedRangeLast().highlight.toObject();

    document.dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, cancelable: true, button: 2 }));

    expect(resized).toEqual(RESIZED);
    expect(hot.getSelected()).toEqual(resized);
    expect(hot.getSelectedRangeLast().highlight.toObject()).toEqual(highlight);
    expect(hot.getPlugin('selectionHandles').isDragActive()).toBe(false);

    mouse('mousemove', 90);
    mouse('mouseup', 90);

    expect(hot.getSelected()).toEqual(resized);
  });

  it('should keep the resized range when the drag is released', () => {
    hot.selectCells([[3, 3, 5, 5]]);
    dragBottomHandle();

    mouse('mousemove', 70);
    mouse('mouseup', 70);

    expect(hot.getSelected()).toEqual([[3, 3, 7, 5]]);

    mouse('mousemove', 90);

    expect(hot.getSelected()).toEqual([[3, 3, 7, 5]]);
    expect(hot.getPlugin('selectionHandles').isDragActive()).toBe(false);
  });
});
