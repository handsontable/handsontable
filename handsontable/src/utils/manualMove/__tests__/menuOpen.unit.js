import Handsontable from 'handsontable/base';
import {
  AutoColumnSize, ContextMenu, DropdownMenu, ManualColumnMove, ManualRowMove, registerPlugin,
} from 'handsontable/plugins';
import { TEST_LICENSE_KEY } from '../../../../test/helpers/licenseKey';

registerPlugin(AutoColumnSize);
registerPlugin(ContextMenu);
registerPlugin(DropdownMenu);
registerPlugin(ManualColumnMove);
registerPlugin(ManualRowMove);

/**
 * A menu takes the grid's keys without the grid stopping listening, so the keyboard move ends when one opens: the
 * keys that steer the move stop reaching it, and the next arrow key after the menu closes moved the block.
 */
describe('Keyboard move: a menu that opens ends it', () => {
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
   * Creates a grid of three columns and three rows with both menus and both moves.
   */
  function createGrid() {
    hot = new Handsontable(container, {
      licenseKey: TEST_LICENSE_KEY,
      data: [['A1', 'B1', 'C1'], ['A2', 'B2', 'C2'], ['A3', 'B3', 'C3']],
      colHeaders: true,
      rowHeaders: true,
      contextMenu: true,
      dropdownMenu: true,
      manualColumnMove: true,
      manualRowMove: true,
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

  it('should end a column move when the context menu opens', () => {
    createGrid();
    hot.selectColumns(0);
    hot.listen();
    pressKey('g', { ctrlKey: true, altKey: true });

    expect(hot.rootElement.classList.contains('on-keyboard-moving--columns')).toBe(true);

    hot.getPlugin('contextMenu').open({ top: 0, left: 0 });
    hot.getPlugin('contextMenu').close();
    hot.listen();
    pressKey('ArrowRight');

    expect(hot.getDataAtRow(0)).toEqual(['A1', 'B1', 'C1']);
  });

  it('should end a row move when the column menu opens', () => {
    createGrid();
    hot.selectRows(0);
    hot.listen();
    pressKey('g', { ctrlKey: true, altKey: true });

    expect(hot.rootElement.classList.contains('on-keyboard-moving--rows')).toBe(true);

    hot.getPlugin('dropdownMenu').open({ top: 0, left: 0 });
    hot.getPlugin('dropdownMenu').close();
    hot.listen();
    pressKey('ArrowDown');

    expect(hot.getDataAtCol(0)).toEqual(['A1', 'A2', 'A3']);
  });
});
