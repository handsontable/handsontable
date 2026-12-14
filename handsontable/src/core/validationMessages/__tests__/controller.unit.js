import Handsontable from '../../../index';
import { TEST_LICENSE_KEY } from '../../../../test/helpers/licenseKey';
import { getValidationMessages } from '../validationMessages';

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
   * Moves the selection onto a cell with the keyboard: selects the cell below it through the API, then presses
   * ArrowUp.
   *
   * @param {number} row The visual row index.
   * @param {number} col The visual column index.
   */
  function moveWithKeyTo(row, col) {
    hot.selectCell(row + 1, col);
    document.documentElement.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowUp', bubbles: true }));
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

  it('reads the meta of a hovered cell through the transient read, storing no meta', async() => {
    await build({ data: Array.from({ length: 20 }, (_, row) => [row === 0 ? 500 : 20, 'yes']) });

    const storedBefore = hot.getCellsMeta().length;
    const getCellMeta = jest.spyOn(hot, 'getCellMeta');
    const getCellMetaTransient = jest.spyOn(hot, 'getCellMetaTransient');

    for (let row = 0; row < hot.countRenderedRows(); row++) {
      const TD = hot.getCell(row, 0);

      TD.dispatchEvent(new MouseEvent('mouseover', { bubbles: true }));
      TD.dispatchEvent(new MouseEvent('mouseout', { bubbles: true, relatedTarget: document.body }));
    }

    expect(getCellMeta).not.toHaveBeenCalled();
    expect(getCellMetaTransient).toHaveBeenCalled();
    expect(hot.getCellsMeta().length).toBe(storedBefore);
  });

  it('completes the validation and the rejected edit when the `validationMessage` function throws', async() => {
    const consoleError = jest.spyOn(console, 'error').mockImplementation(() => {});

    try {
      await build({
        columns: [
          {
            validator: (value, callback) => callback(Number(value) <= 100),
            validationMessage: () => {
              throw new Error('Broken message');
            },
          },
          {
            validator: (value, callback) => callback(value === 'yes' || value === 'no'),
            validationMessage: () => {
              throw new Error('Broken message');
            },
            allowInvalid: false,
          },
        ],
      });

      expect(hot.getCellMeta(0, 0).valid).toBe(false);
      expect(hot.getCellMeta(0, 0).invalidReason).toBeUndefined();

      await edit(0, 1, 'maybe');

      const editor = hot.getActiveEditor();

      expect(editor.isOpened()).toBe(true);
      expect(editor.isWaiting()).toBe(false);
      expect(hot.getDataAtCell(0, 1)).toBe('yes');

      editor.setValue('no');
      editor.finishEditing();
      await flush();

      expect(editor.isOpened()).toBe(false);
      expect(hot.getDataAtCell(0, 1)).toBe('no');
      expect(consoleError).toHaveBeenCalled();
    } finally {
      consoleError.mockRestore();
    }
  });

  it('opens the popup at once when a key moves the selection to an invalid cell', async() => {
    await build();

    moveWithKeyTo(0, 0);

    expect(popups().length).toBe(1);
    expect(popups()[0].hidden).toBe(false);
    expect(popups()[0].textContent).toContain('Qty must be 1 to 100');
  });

  it('opens no popup when the API selects an invalid cell', async() => {
    await build();

    hot.selectCell(1, 0);
    hot.selectCell(0, 0);
    await flush();

    expect(popups().every(popup => popup.hidden)).toBe(true);
    expect(hot.getCell(0, 0).getAttribute('aria-describedby') ?? '').not.toContain('validation-message');
  });

  it('closes a popup the keyboard opened when the API moves the selection to another invalid cell', async() => {
    await build({ data: [[500, 'yes'], [20, 'yes'], [700, 'yes']] });

    moveWithKeyTo(0, 0);

    expect(popups()[0].hidden).toBe(false);

    hot.selectCell(2, 0);
    await flush();

    expect(popups().every(popup => popup.hidden)).toBe(true);
    expect(hot.getCellMeta(2, 0).valid).toBe(false);
  });

  it('removes the popup, its hooks and its window listener when the option is turned off at runtime', async() => {
    await build();

    moveWithKeyTo(0, 0);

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

    moveWithKeyTo(0, 0);

    expect(popups()).toEqual([]);
    expect(hot.getCell(0, 0).getAttribute('aria-describedby') ?? '').not.toContain('validation-message');
  });

  it('turns the popup on again when the option comes back', async() => {
    await build();

    hot.updateSettings({ validationMessages: false });
    hot.updateSettings({ validationMessages: true });
    moveWithKeyTo(0, 0);

    expect(popups().length).toBe(1);
    expect(popups()[0].hidden).toBe(false);
  });

  it('removes the open popup and its window listener when the grid is destroyed', async() => {
    await build();

    moveWithKeyTo(0, 0);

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
    expect(addFinishListener).toHaveBeenCalledTimes(2);

    const listener = addFinishListener.mock.calls[1][0];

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

    const listener = addFinishListener.mock.calls[1][0];
    const otherEditor = { _removeFinishListener: jest.fn(), isOpened: () => false };
    const getActiveEditor = jest.spyOn(hot, 'getActiveEditor').mockReturnValue(otherEditor);

    listener();
    getActiveEditor.mockRestore();

    expect(removeFinishListener).toHaveBeenCalledWith(listener);
    expect(otherEditor._removeFinishListener).not.toHaveBeenCalled();
  });
});
