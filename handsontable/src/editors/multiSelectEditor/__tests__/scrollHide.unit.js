import Handsontable from '../../../index';
import { TEST_LICENSE_KEY } from '../../../../test/helpers/licenseKey';

describe('MultiSelectEditor: a list hidden for a scroll', () => {
  let container;
  let hot;

  beforeEach(() => {
    container = document.createElement('div');
    document.body.append(container);
    hot = new Handsontable(container, {
      data: [[[], 'b'], [[], 'd']],
      columns: [
        { type: 'multiselect', source: ['Red', 'Green', 'Blue'] },
        {},
      ],
      licenseKey: TEST_LICENSE_KEY,
    });
  });

  afterEach(() => {
    hot?.destroy();
    hot = null;
    container.remove();
  });

  /**
   * Opens the editor of a cell, picks an option, and hides the list the way a scroll that takes the cell
   * out of the rendered range does (the edited cell has no rectangle).
   *
   * @param {number} row The visual row of the multi-select cell.
   * @returns {object} The editor.
   */
  function openPickAndHide(row) {
    hot.selectCell(row, 0);

    const editor = hot.getActiveEditor();

    editor.beginEditing();

    const checkbox = editor.dropdownContainerElement.querySelector('input[type="checkbox"]');

    checkbox.checked = true;
    checkbox.dispatchEvent(new Event('change', { bubbles: true }));

    const rect = jest.spyOn(editor, 'getEditedCellRect').mockReturnValue(null);

    editor.refreshDimensions();
    rect.mockRestore();

    return editor;
  }

  /**
   * Counts the shortcuts the editor context holds for a key.
   *
   * @param {string} key The key.
   * @returns {number}
   */
  function countEditorShortcuts(key) {
    return hot.getShortcutManager().getContext('editor').getShortcuts([key]).length;
  }

  it('keeps the edit alive while hidden', () => {
    const editor = openPickAndHide(0);

    expect(editor.isOpened()).toBe(false);
    expect(editor.state).toBe('STATE_EDITING');
    expect(editor.getValue()).toEqual(['Red']);
  });

  it('ends the hidden edit with a full teardown when the grid prepares the editor again', () => {
    const arrowDownShortcuts = countEditorShortcuts('arrowdown');
    const editor = openPickAndHide(0);

    // A render brought the cell back without a scroll, and a data write treats the hidden editor as closed.
    hot.setDataAtCell(1, 1, 'fed');

    expect(editor.state).toBe('STATE_VIRGIN');
    expect(countEditorShortcuts('arrowdown')).toBe(arrowDownShortcuts);

    hot.runHooks('afterScroll');

    expect(editor.isOpened()).toBe(false);
    expect(editor.dropdownContainerElement.parentElement.style.display).toBe('none');
  });

  it('carries no picks of the ended edit into the next cell', () => {
    openPickAndHide(0);
    hot.setDataAtCell(1, 1, 'fed');

    hot.selectCell(1, 0);

    expect(hot.getActiveEditor().getValue()).toEqual([]);
  });
});
