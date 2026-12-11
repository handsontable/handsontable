import Handsontable from '../../../index';
import { TEST_LICENSE_KEY } from '../../../../test/helpers/licenseKey';
import { getValidationMessages } from '../validationMessages';

jest.mock('../../../utils/ui/popup/cellInView', () => ({
  ...jest.requireActual('../../../utils/ui/popup/cellInView'),
  isPopupCellInView: () => true,
}));

/**
 * Lets the validator microtasks, and what their answers queue, run.
 */
async function flush() {
  for (let i = 0; i < 30; i++) {
    await Promise.resolve();
  }
}

/**
 * Accepts a number from 1 to 100 and gives a message otherwise.
 *
 * @param {*} value The validated value.
 * @param {Function} callback The validator callback.
 */
function qtyValidator(value, callback) {
  const number = Number(value);

  callback(number >= 1 && number <= 100, 'Qty must be 1 to 100');
}

describe('the validation message popup controller', () => {
  let container;
  let hot;

  beforeEach(() => {
    container = document.createElement('div');
    document.body.appendChild(container);
  });

  afterEach(() => {
    hot?.destroy();
    hot = null;
    container.remove();
  });

  /**
   * Builds a grid with the popup on, a Qty column whose validator passes a message, and an `allowInvalid: false`
   * column, then validates every cell.
   *
   * @param {object} settings The settings merged over the defaults.
   * @returns {Promise<Handsontable>}
   */
  async function build(settings = {}) {
    hot = new Handsontable(container, {
      data: [[500, 'yes'], [20, 'yes'], [30, 'yes']],
      validationMessages: true,
      columns: [
        { validator: qtyValidator },
        {
          validator: (value, callback) => callback(value === 'yes' || value === 'no', 'Enter yes or no'),
          allowInvalid: false,
        },
      ],
      licenseKey: TEST_LICENSE_KEY,
      ...settings,
    });

    await new Promise(resolve => hot.validateCells(resolve));
    await flush();

    return hot;
  }

  /**
   * Returns the popup elements in the document.
   *
   * @returns {HTMLElement[]}
   */
  function popups() {
    return Array.from(document.querySelectorAll('.htValidationMessage'));
  }

  /**
   * Opens the editor of a cell and finishes it with a value.
   *
   * @param {number} row The visual row index.
   * @param {number} col The visual column index.
   * @param {string} value The value.
   */
  async function edit(row, col, value) {
    hot.selectCell(row, col);

    const editor = hot.getActiveEditor();

    editor.beginEditing();
    editor.setValue(value);
    editor.finishEditing();
    await flush();
  }

  it('removes the popup, its hooks and its window listener when the option is turned off at runtime', async() => {
    await build();

    hot.selectCell(0, 0);

    expect(popups().length).toBe(1);
    expect(popups()[0].hidden).toBe(false);

    const removeHook = jest.spyOn(hot, 'removeHook');
    const removeListener = jest.spyOn(hot.rootWindow, 'removeEventListener');

    hot.updateSettings({ validationMessages: false });

    expect(getValidationMessages(hot).isEnabled()).toBe(false);
    expect(popups()).toEqual([]);
    expect(removeHook.mock.calls.map(([name]) => name).sort())
      .toEqual(expect.arrayContaining(['afterDeselect', 'afterRender', 'afterSelectionEnd', 'postAfterValidate']));
    expect(removeListener).toHaveBeenCalledWith('keydown', expect.any(Function), { capture: true });

    hot.selectCell(1, 0);
    hot.selectCell(0, 0);

    expect(popups()).toEqual([]);
    expect(hot.getCell(0, 0).getAttribute('aria-describedby') ?? '').not.toContain('validation-message');
  });

  it('turns the popup on again when the option comes back', async() => {
    await build();

    hot.updateSettings({ validationMessages: false });
    hot.updateSettings({ validationMessages: true });
    hot.selectCell(0, 0);

    expect(popups().length).toBe(1);
    expect(popups()[0].hidden).toBe(false);
  });

  it('removes the open popup and its window listener when the grid is destroyed', async() => {
    await build();

    hot.selectCell(0, 0);

    expect(popups()[0].hidden).toBe(false);

    const removeListener = jest.spyOn(hot.rootWindow, 'removeEventListener');

    hot.destroy();
    hot = null;

    expect(popups()).toEqual([]);
    expect(removeListener).toHaveBeenCalledWith('keydown', expect.any(Function), { capture: true });
    expect(() => {
      window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
    }).not.toThrow();
  });

  it('removes its finish listener from the editor of a rejected edit when the option is turned off', async() => {
    await build();

    hot.selectCell(0, 1);

    const editor = hot.getActiveEditor();
    const addFinishListener = jest.spyOn(editor, '_addFinishListener');
    const removeFinishListener = jest.spyOn(editor, '_removeFinishListener');

    await edit(0, 1, 'maybe');

    expect(hot.getActiveEditor()).toBe(editor);
    expect(editor.isOpened()).toBe(true);
    expect(addFinishListener).toHaveBeenCalledTimes(1);

    const listener = addFinishListener.mock.calls[0][0];

    hot.updateSettings({ validationMessages: false });

    expect(removeFinishListener).toHaveBeenCalledWith(listener);
  });

  it('removes its finish listener from the editor that got it, not from the active editor', async() => {
    await build();

    hot.selectCell(0, 1);

    const editor = hot.getActiveEditor();
    const addFinishListener = jest.spyOn(editor, '_addFinishListener');
    const removeFinishListener = jest.spyOn(editor, '_removeFinishListener');

    await edit(0, 1, 'maybe');

    const listener = addFinishListener.mock.calls[0][0];
    const otherEditor = { _removeFinishListener: jest.fn(), isOpened: () => false };
    const getActiveEditor = jest.spyOn(hot, 'getActiveEditor').mockReturnValue(otherEditor);

    listener();
    getActiveEditor.mockRestore();

    expect(removeFinishListener).toHaveBeenCalledWith(listener);
    expect(otherEditor._removeFinishListener).not.toHaveBeenCalled();
  });
});
