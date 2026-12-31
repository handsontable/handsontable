import Handsontable from 'handsontable/base';
import {
  AutoColumnSize, ContextMenu, DropdownMenu, ManualColumnResize, ManualRowResize, registerPlugin,
} from 'handsontable/plugins';
import { TEST_LICENSE_KEY } from '../../../../test/helpers/licenseKey';

registerPlugin(AutoColumnSize);
registerPlugin(ContextMenu);
registerPlugin(DropdownMenu);
registerPlugin(ManualColumnResize);
registerPlugin(ManualRowResize);

/**
 * A menu takes the grid's keys without the grid stopping listening, and its arrow keys, `Enter` and `Escape` are the
 * keyboard resize's own, so the resize ends when a menu opens: the next arrow key after the menu closes resized the
 * header.
 */
describe('Keyboard resize: a menu that opens ends it', () => {
  let container;
  let hot;

  beforeEach(() => {
    container = document.body.appendChild(document.createElement('div'));
  });

  afterEach(() => {
    hot?.destroy();
    hot = null;
    container.remove();
  });

  /**
   * Creates a grid with both menus and both resizes.
   */
  function createGrid() {
    hot = new Handsontable(container, {
      licenseKey: TEST_LICENSE_KEY,
      data: [['A1', 'B1'], ['A2', 'B2']],
      colHeaders: true,
      rowHeaders: true,
      contextMenu: true,
      dropdownMenu: true,
      manualColumnResize: true,
      manualRowResize: true,
    });
  }

  /**
   * Sends a key to the element that holds the focus.
   *
   * @param {string} key The `KeyboardEvent.key` value.
   * @param {object} [init] Modifier flags.
   */
  function pressKey(key, init = {}) {
    (document.activeElement ?? document.body).dispatchEvent(new KeyboardEvent('keydown', {
      key, bubbles: true, cancelable: true, ...init,
    }));
  }

  it('should end a column resize when the context menu opens', () => {
    createGrid();
    hot.selectCell(0, 0);
    hot.listen();
    pressKey('r', { ctrlKey: true, altKey: true });

    const widthBefore = hot.getColWidth(0);

    hot.getPlugin('contextMenu').open({ top: 0, left: 0 });
    hot.getPlugin('contextMenu').close();
    hot.listen();
    pressKey('ArrowRight');
    pressKey('Enter');

    expect(hot.getColWidth(0)).toBe(widthBefore);
  });

  it('should end a row resize when the column menu opens', () => {
    createGrid();
    hot.selectRows(0);
    hot.listen();
    pressKey('r', { ctrlKey: true, altKey: true });

    const heightBefore = hot.getRowHeight(0);

    hot.getPlugin('dropdownMenu').open({ top: 0, left: 0 });
    hot.getPlugin('dropdownMenu').close();
    hot.listen();
    pressKey('ArrowDown');
    pressKey('Enter');

    expect(hot.getRowHeight(0)).toBe(heightBefore);
  });
});
