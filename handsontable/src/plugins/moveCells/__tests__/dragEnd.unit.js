import Handsontable from '../../../base';
import { registerPlugin } from '../../registry';
import { MoveCells } from '../moveCells';
import { TEST_LICENSE_KEY } from '../../../../test/helpers/licenseKey';

/**
 * How a MoveCells drag ends before or outside a release in the grid's own document: Escape cancels it
 * from the press on, because the preview shows at press time, and a release in a parent frame moves nothing,
 * because its coordinates belong to another viewport.
 */
describe('MoveCells drag end', () => {
  let container;
  let hot;

  beforeAll(() => {
    registerPlugin(MoveCells);
  });

  afterEach(() => {
    hot?.destroy();
    hot = null;
    container?.remove();
    container = null;
  });

  /**
   * Builds a grid with the moveCells plugin on, in the given document, and selects a range.
   *
   * @param {Document} doc The document of the grid.
   * @returns {object} The Handsontable instance.
   */
  function build(doc) {
    container = doc.createElement('div');
    doc.body.appendChild(container);
    hot = new Handsontable(container, {
      data: Array.from({ length: 10 }, (_, row) => Array.from({ length: 10 }, (__, col) => `${row}-${col}`)),
      moveCells: true,
      licenseKey: TEST_LICENSE_KEY,
    });
    hot.selectCell(1, 1, 2, 2);

    return hot;
  }

  /**
   * Presses the move band of the selection with the primary button.
   *
   * @returns {MouseEvent} The press.
   */
  function pressBand() {
    const press = new hot.rootWindow.MouseEvent('mousedown', {
      bubbles: true, cancelable: true, button: 0, buttons: 1, clientX: 5, clientY: 5,
    });

    hot.rootElement.dispatchEvent(press);
    hot.runHooks('afterOnSelectionEdgeMouseDown', press);

    return press;
  }

  it('should cancel the drag on an Escape pressed before any move, and move nothing on the release', () => {
    build(document);

    const plugin = hot.getPlugin('moveCells');
    const moveCellRange = jest.spyOn(plugin, 'moveCellRange');

    pressBand();

    expect(plugin.isDragActive()).toBe(true);
    expect(hot.rootElement.classList.contains('ht__moving')).toBe(true);

    const escape = new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true });

    document.body.dispatchEvent(escape);

    expect(escape.defaultPrevented).toBe(true);
    expect(plugin.isDragActive()).toBe(false);
    expect(hot.rootElement.classList.contains('ht__moving')).toBe(false);

    document.documentElement.dispatchEvent(new MouseEvent('mouseup', { bubbles: true, button: 0, clientX: 400 }));

    expect(moveCellRange).not.toHaveBeenCalled();
  });

  it('should start no drag and show no preview on a middle press of the band', () => {
    build(document);

    const plugin = hot.getPlugin('moveCells');
    const press = new MouseEvent('mousedown', { bubbles: true, cancelable: true, button: 1, buttons: 4 });

    hot.runHooks('afterOnSelectionEdgeMouseDown', press);

    expect(plugin.isDragActive()).toBe(false);
    expect(hot.rootElement.classList.contains('ht__moving')).toBe(false);
  });

  it('should end the drag with no move and no selection on a release in a parent frame', () => {
    build(document);

    const parentDocument = document.implementation.createHTMLDocument('parent');
    const parentWindow = { document: parentDocument, frameElement: null };
    const plugin = hot.getPlugin('moveCells');
    const moveCellRange = jest.spyOn(plugin, 'moveCellRange');
    const selectCell = jest.spyOn(hot, 'selectCell');
    const frameElementSpy = jest.spyOn(window, 'frameElement', 'get').mockReturnValue(document.createElement('iframe'));
    const parentSpy = jest.spyOn(window, 'parent', 'get').mockReturnValue(parentWindow);

    pressBand();
    frameElementSpy.mockRestore();
    parentSpy.mockRestore();
    document.documentElement.dispatchEvent(new MouseEvent('mousemove', {
      bubbles: true, button: 0, buttons: 1, clientX: 300, clientY: 300,
    }));
    parentDocument.documentElement.dispatchEvent(new MouseEvent('mouseup', {
      bubbles: true, button: 0, clientX: 5, clientY: 5,
    }));

    expect(plugin.isDragActive()).toBe(false);
    expect(hot.rootElement.classList.contains('ht__moving')).toBe(false);
    expect(moveCellRange).not.toHaveBeenCalled();
    expect(selectCell).not.toHaveBeenCalled();
  });
});
