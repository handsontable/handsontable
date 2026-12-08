import HyperFormula from 'hyperformula';
import Handsontable from '../../../index';
import { TEST_LICENSE_KEY } from '../../../../test/helpers/licenseKey';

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

/**
 * Accepts a number from 1 to 100 and gives no message.
 *
 * @param {*} value The validated value.
 * @param {Function} callback The validator callback.
 */
function silentValidator(value, callback) {
  const number = Number(value);

  callback(number >= 1 && number <= 100);
}

/**
 * Returns the popup element.
 *
 * @returns {HTMLElement|null}
 */
function getPopup() {
  return document.querySelector('.htValidationMessage');
}

/**
 * Returns the text of the cell's description, read through `aria-describedby`.
 *
 * @param {HTMLTableCellElement} TD The cell element.
 * @returns {string[]}
 */
function getDescriptionTexts(TD) {
  return (TD.getAttribute('aria-describedby') ?? '')
    .split(' ')
    .filter(id => id.startsWith('ht-description-'))
    .map(id => document.getElementById(id)?.textContent ?? '');
}

describe('ValidationMessages', () => {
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
   * Builds a grid.
   *
   * @param {object} settings The settings merged over the defaults.
   * @returns {Handsontable}
   */
  function build(settings) {
    hot = new Handsontable(container, {
      data: [[10, 'a'], [20, 'b'], [30, 'c']],
      validationMessages: true,
      licenseKey: TEST_LICENSE_KEY,
      ...settings,
    });

    return hot;
  }

  describe('the message on the cell meta', () => {
    it('stores the message a validator passes to its callback', async() => {
      build({ columns: [{ validator: qtyValidator }, {}] });

      hot.setDataAtCell(0, 0, 500);
      await flush();

      expect(hot.getCellMeta(0, 0).valid).toBe(false);
      expect(hot.getCellMeta(0, 0).invalidReason).toBe('Qty must be 1 to 100');
    });

    it('takes the message from a string validationMessage option', async() => {
      build({ columns: [{ validator: silentValidator, validationMessage: 'Enter a quantity' }, {}] });

      hot.setDataAtCell(0, 0, 500);
      await flush();

      expect(hot.getCellMeta(0, 0).invalidReason).toBe('Enter a quantity');
    });

    it('takes the message from a function validationMessage option, called with the value and the meta', async() => {
      const option = jest.fn((value, cellProperties) => `${value} is not allowed in column ${cellProperties.col}`);

      build({ columns: [{ validator: silentValidator, validationMessage: option }, {}] });

      hot.setDataAtCell(1, 0, 500);
      await flush();

      expect(hot.getCellMeta(1, 0).invalidReason).toBe('500 is not allowed in column 0');
    });

    it('prefers the message of the validator callback over the option', async() => {
      build({ columns: [{ validator: qtyValidator, validationMessage: 'Enter a quantity' }, {}] });

      hot.setDataAtCell(0, 0, 500);
      await flush();

      expect(hot.getCellMeta(0, 0).invalidReason).toBe('Qty must be 1 to 100');
    });

    it('removes the message when the cell becomes valid', async() => {
      build({ columns: [{ validator: qtyValidator }, {}] });

      hot.setDataAtCell(0, 0, 500);
      await flush();
      hot.setDataAtCell(0, 0, 50);
      await flush();

      expect(hot.getCellMeta(0, 0).valid).toBe(true);
      expect(hot.getCellMeta(0, 0).invalidReason).toBeUndefined();
    });

    it('stores no message when an afterValidate listener flips the answer to valid', async() => {
      build({
        columns: [{ validator: qtyValidator }, {}],
        afterValidate: () => true,
      });

      hot.setDataAtCell(0, 0, 500);
      await flush();

      expect(hot.getCellMeta(0, 0).valid).toBe(true);
      expect(hot.getCellMeta(0, 0).invalidReason).toBeUndefined();
    });

    it('keeps a one-argument validator working, with no message', async() => {
      build({ columns: [{ validator: silentValidator }, {}] });

      hot.setDataAtCell(0, 0, 500);
      await flush();

      expect(hot.getCellMeta(0, 0).valid).toBe(false);
      expect(hot.getCellMeta(0, 0).invalidReason).toBeUndefined();
    });
  });

  describe('the popup and the description', () => {
    it('shows the message for the cell selected with the keyboard, aria-hidden', async() => {
      build({ columns: [{ validator: qtyValidator }, {}] });

      hot.setDataAtCell(1, 0, 500);
      await flush();
      hot.selectCell(0, 0);
      hot.listen();

      expect(getPopup().hidden).toBe(true);

      document.documentElement.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowDown', bubbles: true }));

      expect(hot.getSelectedRangeActive().highlight.row).toBe(1);
      expect(getPopup().hidden).toBe(false);
      expect(getPopup().textContent).toBe('Qty must be 1 to 100');
      expect(getPopup().getAttribute('aria-hidden')).toBe('true');
      expect(hot.getPlugin('validationMessages').getVisibleMessage())
        .toEqual({ row: 1, col: 0, message: 'Qty must be 1 to 100' });
    });

    it('hides the popup when the selection leaves the invalid cell', async() => {
      build({ columns: [{ validator: qtyValidator }, {}] });

      hot.setDataAtCell(0, 0, 500);
      await flush();
      hot.selectCell(0, 0);

      expect(getPopup().hidden).toBe(false);

      hot.selectCell(0, 1);

      expect(getPopup().hidden).toBe(true);
    });

    it('adds the message to the description of the invalid cell', async() => {
      build({ columns: [{ validator: qtyValidator }, {}] });

      hot.setDataAtCell(0, 0, 500);
      await flush();

      expect(getDescriptionTexts(hot.getCell(0, 0))).toEqual(['Qty must be 1 to 100']);
      expect(getDescriptionTexts(hot.getCell(1, 0))).toEqual([]);
    });

    it('shows the message of a rejected edit under allowInvalid: false while the editor stays open, and hides it on cancel', async() => {
      build({ columns: [{ validator: qtyValidator, allowInvalid: false }, {}] });

      hot.selectCell(0, 0);

      const editor = hot.getActiveEditor();

      editor.beginEditing();
      editor.setValue('500');
      editor.finishEditing();
      await flush();

      expect(editor.isOpened()).toBe(true);
      expect(hot.getDataAtCell(0, 0)).toBe(10);
      expect(getPopup().hidden).toBe(false);
      expect(getPopup().textContent).toBe('Qty must be 1 to 100');

      editor.cancelChanges();
      await flush();

      expect(editor.isOpened()).toBe(false);
      expect(getPopup().hidden).toBe(true);
      expect(hot.getCellMeta(0, 0).invalidReason).toBeUndefined();
      expect(hot.getPlugin('validationMessages').getMessage(0, 0)).toBeNull();
    });

    it('removes the popup when the plugin is disabled', async() => {
      build({ columns: [{ validator: qtyValidator }, {}] });

      hot.setDataAtCell(0, 0, 500);
      await flush();
      hot.selectCell(0, 0);
      hot.updateSettings({ validationMessages: false });

      expect(getPopup()).toBeNull();
      expect(getDescriptionTexts(hot.getCell(0, 0))).toEqual([]);
    });
  });

  describe('a formula error cell', () => {
    it('shows no popup and adds no description part, even when the validator rejected the value', async() => {
      build({
        data: [[1, '=1/0'], [2, '=A2*2']],
        formulas: { engine: HyperFormula },
        columns: [{}, { validator: (value, callback) => callback(false, 'Not allowed') }],
      });

      hot.validateCells();
      await flush();

      expect(hot.getCellMeta(0, 1).valid).toBe(false);
      expect(hot.getCellMeta(1, 1).valid).toBe(false);

      hot.selectCell(0, 1);

      expect(getPopup().hidden).toBe(true);
      expect(getDescriptionTexts(hot.getCell(0, 1))).toEqual([]);

      hot.selectCell(1, 1);

      expect(getPopup().hidden).toBe(false);
      expect(getPopup().textContent).toBe('Not allowed');
      expect(getDescriptionTexts(hot.getCell(1, 1))).toEqual(['Not allowed']);
    });
  });
});
