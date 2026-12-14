import Core from 'handsontable/core';
import { registerCellType } from 'handsontable/cellTypes/registry';
import { TextCellType } from 'handsontable/cellTypes/textType';
import { MultiSelectCellType } from 'handsontable/cellTypes/multiSelectType';
import { announce } from '../../../utils/a11yAnnouncer';
import { TEST_LICENSE_KEY } from '../../../../test/helpers/licenseKey';

jest.mock('../../../utils/a11yAnnouncer', () => ({
  ...jest.requireActual('../../../utils/a11yAnnouncer'),
  announce: jest.fn(() => null),
}));

registerCellType(TextCellType);
registerCellType(MultiSelectCellType);

describe('MultiSelectEditor search announcement', () => {
  let container;
  let core;

  beforeEach(() => {
    container = document.createElement('div');
    document.body.appendChild(container);
    core = new Core(container, {
      theme: 'ht-theme-main',
      licenseKey: TEST_LICENSE_KEY,
      data: [[[]]],
      columns: [{ type: 'multiselect', source: ['apple', 'apricot', 'banana'] }],
    });
    core.init();
    core.selectCell(0, 0);
    core.getActiveEditor().beginEditing();
    announce.mockClear();
  });

  afterEach(() => {
    core.destroy();
    container.remove();
  });

  /**
   * Types a query into the editor's search, the way a keystroke reaches it.
   *
   * @param {string} query The query.
   */
  function search(query) {
    core.getActiveEditor().dropdownController.getInputController().runLocalHooks('triggerFilter', query);
  }

  it('announces the options a search leaves while the editor stays open', () => {
    search('ap');

    expect(core.getActiveEditor().isOpened()).toBe(true);
    expect(announce).toHaveBeenCalledWith('2 choices available. First: apple', 'polite');
  });

  it('announces the options the character that opens the editor leaves', () => {
    core.getActiveEditor().finishEditing(true);
    announce.mockClear();
    core.getActiveEditor().beginEditing(null, new KeyboardEvent('keydown', { key: 'p', keyCode: 80 }));

    expect(core.getActiveEditor().isOpened()).toBe(true);
    expect(announce).toHaveBeenCalledWith('2 choices available. First: apple', 'polite');
  });

  it('announces nothing when the search closes the editor because its cell is no longer rendered', () => {
    const editor = core.getActiveEditor();

    editor.getEditedCellRect = () => null;
    search('ap');

    expect(editor.isOpened()).toBe(false);
    expect(announce).not.toHaveBeenCalled();
  });
});
