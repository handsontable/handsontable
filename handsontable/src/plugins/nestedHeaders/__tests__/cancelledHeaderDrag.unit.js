import Handsontable from 'handsontable/base';
import { NestedHeaders, ManualColumnMove, registerPlugin } from 'handsontable/plugins';
import { registerAllCellTypes } from 'handsontable/registry';
import { TEST_LICENSE_KEY } from '../../../../test/helpers/licenseKey';

registerAllCellTypes();
registerPlugin(NestedHeaders);
registerPlugin(ManualColumnMove);

/**
 * After the drag controller cancels a header move (Escape) while the button is still down, the rest of the
 * press does nothing: hovering other nested headers must not grow the column selection.
 */
describe('NestedHeaders – the rest of a cancelled header move', () => {
  let container;
  let hot;

  beforeEach(() => {
    container = document.createElement('div');
    document.body.appendChild(container);
    hot = new Handsontable(container, {
      licenseKey: TEST_LICENSE_KEY,
      data: [['a1', 'b1', 'c1', 'd1', 'e1']],
      manualColumnMove: true,
      nestedHeaders: [
        ['A', 'B', 'C', 'D', 'E'],
      ],
    });
  });

  afterEach(() => {
    hot?.destroy();
    hot = null;
    container.remove();
  });

  /**
   * Presses the header of the selected column 1 and drags it past the move tolerance.
   */
  function pressAndDragSelectedHeader() {
    const event = new MouseEvent('mousedown', { button: 0, bubbles: true, clientX: 100, clientY: 10 });
    const coords = hot._createCellCoords(-1, 1);
    const label = document.createElement('span');

    label.className = 'colHeader';
    label.dispatchEvent(event);
    hot.selectColumns(1);

    hot.runHooks('beforeOnCellMouseDown', event, coords, document.createElement('th'), {
      row: false, column: false, cell: false,
    });
    hot.runHooks('afterOnCellMouseDown', event, coords, document.createElement('th'));

    hot.rootDocument.documentElement.dispatchEvent(new MouseEvent('mousemove', {
      bubbles: true,
      clientX: 130,
      clientY: 10,
    }));
  }

  /**
   * Hovers a header with the button held, the way TableView reports it.
   *
   * @param {number} column The visual column of the header.
   */
  function hoverHeader(column) {
    const event = new MouseEvent('mouseover');
    const coords = hot._createCellCoords(-1, column);
    const controller = { row: false, column: false, cell: false };

    hot.runHooks('beforeOnCellMouseOver', event, coords, document.createElement('th'), controller);
    hot.runHooks('afterOnCellMouseOver', event, coords, document.createElement('th'));
  }

  it('should not grow the column selection after Escape cancelled the move', () => {
    jest.spyOn(hot.view, 'isMouseDown').mockReturnValue(true);
    pressAndDragSelectedHeader();

    expect(hot._getDragController().isDragging()).toBe(true);

    hot.rootDocument.body.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));

    expect(hot._getDragController().isPressCancelled()).toBe(true);

    hoverHeader(3);

    expect(hot.getSelectedRange().map(range => [range.from.col, range.to.col])).toEqual([[1, 1]]);
  });

  it('should grow the column selection over a hovered header in a drag that no cancel touched', () => {
    jest.spyOn(hot.view, 'isMouseDown').mockReturnValue(true);
    hot.selectCell(0, 0);

    const event = new MouseEvent('mousedown', { button: 0 });
    const coords = hot._createCellCoords(-1, 1);

    hot.runHooks('beforeOnCellMouseDown', event, coords, document.createElement('th'), {
      row: false, column: false, cell: false,
    });
    hot.selectColumns(1);
    hot.runHooks('afterOnCellMouseDown', event, coords, document.createElement('th'));

    hoverHeader(3);

    expect(hot.getSelectedRange().map(range => [range.from.col, range.to.col])).toEqual([[1, 3]]);
  });
});
