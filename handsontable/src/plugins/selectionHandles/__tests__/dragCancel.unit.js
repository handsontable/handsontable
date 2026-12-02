import Handsontable from '../../../base';
import { registerPlugin } from '../../registry';
import { SelectionHandles } from '../selectionHandles';
import { TEST_LICENSE_KEY } from '../../../../test/helpers/licenseKey';

/**
 * A handle drag runs on the grid's drag controller, and a cancel puts the range back as it was when the handle
 * was pressed.
 */
describe('selection handle drag cancel', () => {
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

    expect(hot.getSelected()).not.toEqual([[3, 3, 5, 5]]);
  });

  it('should put the range back when Escape cancels the drag', () => {
    hot.selectCells([[5, 5, 3, 3]]);
    dragBottomHandle();
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true }));

    expect(hot.getSelected()).toEqual([[5, 5, 3, 3]]);
    expect(hot.getSelectedRangeLast().highlight.toObject()).toEqual({ row: 5, col: 5 });
    expect(hot.rootElement.classList.contains('ht__resizing-selection--bottom')).toBe(false);
    expect(hot.getPlugin('selectionHandles').isDragActive()).toBe(false);
  });

  it('should put the range back when the context menu cancels the drag', () => {
    hot.selectCells([[5, 5, 3, 3]]);
    dragBottomHandle();
    document.dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, cancelable: true, button: 2 }));

    expect(hot.getSelected()).toEqual([[5, 5, 3, 3]]);
    expect(hot.getSelectedRangeLast().highlight.toObject()).toEqual({ row: 5, col: 5 });
    expect(hot.getPlugin('selectionHandles').isDragActive()).toBe(false);
  });

  it('should keep the resized range when the drag is released', () => {
    hot.selectCells([[3, 3, 5, 5]]);
    dragBottomHandle();

    const resized = hot.getSelected();

    mouse('mouseup', 40);

    expect(hot.getSelected()).toEqual(resized);
    expect(hot.getPlugin('selectionHandles').isDragActive()).toBe(false);
  });
});
