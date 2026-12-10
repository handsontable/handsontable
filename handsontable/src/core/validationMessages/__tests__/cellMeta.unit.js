import Handsontable from '../../../index';
import { TEST_LICENSE_KEY } from '../../../../test/helpers/licenseKey';
import { waitUntil } from '../../../../test/helpers/common';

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
 * Accepts a number from 1 to 100 and gives a message with a title otherwise.
 *
 * @param {*} value The validated value.
 * @param {Function} callback The validator callback.
 */
function titledQtyValidator(value, callback) {
  const number = Number(value);

  callback(number >= 1 && number <= 100, { title: 'Quantity', description: 'Qty must be 1 to 100' });
}

describe('the validation message on the cell meta', () => {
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
   * Builds a grid. The popup option stays at its default, so the meta is proven to work without it.
   *
   * @param {object} settings The settings merged over the defaults.
   * @returns {Handsontable}
   */
  function build(settings) {
    hot = new Handsontable(container, {
      data: [[10, 'a'], [20, 'b'], [30, 'c']],
      licenseKey: TEST_LICENSE_KEY,
      ...settings,
    });

    return hot;
  }

  it('keeps `validationMessages` off and `validationMessage` unset by default', () => {
    build({});

    expect(hot.getSettings().validationMessages).toBe(false);
    expect(hot.getSettings().validationMessage).toBeUndefined();
  });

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

  it('stores the description and the title of an object the validator passes to its callback', async() => {
    build({ columns: [{ validator: titledQtyValidator }, {}] });

    hot.setDataAtCell(0, 0, 500);
    await flush();

    expect(hot.getCellMeta(0, 0).valid).toBe(false);
    expect(hot.getCellMeta(0, 0).invalidReason).toBe('Qty must be 1 to 100');
    expect(hot.getCellMeta(0, 0).invalidReasonTitle).toBe('Quantity');
  });

  it('takes the description and the title from an object validationMessage option', async() => {
    build({
      columns: [{
        validator: silentValidator,
        validationMessage: { title: 'Quantity', description: 'Enter a quantity' },
      }, {}],
    });

    hot.setDataAtCell(0, 0, 500);
    await flush();

    expect(hot.getCellMeta(0, 0).invalidReason).toBe('Enter a quantity');
    expect(hot.getCellMeta(0, 0).invalidReasonTitle).toBe('Quantity');
  });

  it('takes the description and the title from an object a validationMessage function returns', async() => {
    const option = jest.fn(value => ({ title: `Column ${value}`, description: `${value} is not allowed` }));

    build({ columns: [{ validator: silentValidator, validationMessage: option }, {}] });

    hot.setDataAtCell(1, 0, 500);
    await flush();

    expect(hot.getCellMeta(1, 0).invalidReason).toBe('500 is not allowed');
    expect(hot.getCellMeta(1, 0).invalidReasonTitle).toBe('Column 500');
  });

  it('stores no title for an object without one, or with an empty one', async() => {
    build({
      columns: [
        { validator: silentValidator, validationMessage: { description: 'Enter a quantity' } },
        { validator: silentValidator, validationMessage: { title: '', description: 'Enter a price' } },
      ],
    });

    hot.setDataAtCell(0, 0, 500);
    hot.setDataAtCell(0, 1, 500);
    await flush();

    expect(hot.getCellMeta(0, 0).invalidReason).toBe('Enter a quantity');
    expect(hot.getCellMeta(0, 0)).not.toHaveProperty('invalidReasonTitle');
    expect(hot.getCellMeta(0, 1).invalidReason).toBe('Enter a price');
    expect(hot.getCellMeta(0, 1)).not.toHaveProperty('invalidReasonTitle');
  });

  it('counts an object with an empty or missing description as no message', async() => {
    const validator = (value, callback) => callback(false, { title: 'Quantity', description: '' });

    build({
      columns: [
        { validator },
        { validator: silentValidator, validationMessage: { title: 'Price' } },
      ],
    });

    hot.setDataAtCell(0, 0, 500);
    hot.setDataAtCell(0, 1, 500);
    await flush();

    expect(hot.getCellMeta(0, 0).valid).toBe(false);
    expect(hot.getCellMeta(0, 0).invalidReason).toBeUndefined();
    expect(hot.getCellMeta(0, 0)).not.toHaveProperty('invalidReasonTitle');
    expect(hot.getCellMeta(0, 1).invalidReason).toBeUndefined();
    expect(hot.getCellMeta(0, 1)).not.toHaveProperty('invalidReasonTitle');
  });

  it('falls back to the option when the callback object has no description', async() => {
    const validator = (value, callback) => callback(false, { title: 'Quantity' });

    build({ columns: [{ validator, validationMessage: 'Enter a quantity' }, {}] });

    hot.setDataAtCell(0, 0, 500);
    await flush();

    expect(hot.getCellMeta(0, 0).invalidReason).toBe('Enter a quantity');
    expect(hot.getCellMeta(0, 0)).not.toHaveProperty('invalidReasonTitle');
  });

  it('removes the title when the cell becomes valid', async() => {
    build({ columns: [{ validator: titledQtyValidator }, {}] });

    hot.setDataAtCell(0, 0, 500);
    await flush();
    hot.setDataAtCell(0, 0, 50);
    await flush();

    expect(hot.getCellMeta(0, 0).valid).toBe(true);
    expect(hot.getCellMeta(0, 0)).not.toHaveProperty('invalidReason');
    expect(hot.getCellMeta(0, 0)).not.toHaveProperty('invalidReasonTitle');
  });

  it('removes the title when the next message has none', async() => {
    let message = { title: 'Quantity', description: 'Qty must be 1 to 100' };
    const validator = (value, callback) => callback(false, message);

    build({ columns: [{ validator }, {}] });

    hot.setDataAtCell(0, 0, 500);
    await flush();

    expect(hot.getCellMeta(0, 0).invalidReasonTitle).toBe('Quantity');

    message = 'Too many';
    hot.setDataAtCell(0, 0, 600);
    await flush();

    expect(hot.getCellMeta(0, 0).invalidReason).toBe('Too many');
    expect(hot.getCellMeta(0, 0)).not.toHaveProperty('invalidReasonTitle');
  });

  it('stores no title for a string message', async() => {
    build({ columns: [{ validator: qtyValidator, validationMessage: () => 'Enter a quantity' }, {}] });

    hot.setDataAtCell(0, 0, 500);
    await flush();

    expect(hot.getCellMeta(0, 0).invalidReason).toBe('Qty must be 1 to 100');
    expect(hot.getCellMeta(0, 0)).not.toHaveProperty('invalidReasonTitle');
  });

  it('keeps the title on the stored meta after a bulk validation', async() => {
    build({
      data: [[500, 'a'], [20, 'b']],
      columns: [{ validator: titledQtyValidator }, {}],
    });

    hot.validateCells();
    await flush();

    expect(hot.getCellMeta(0, 0).invalidReason).toBe('Qty must be 1 to 100');
    expect(hot.getCellMeta(0, 0).invalidReasonTitle).toBe('Quantity');
    expect(hot.getCellMeta(1, 0)).not.toHaveProperty('invalidReasonTitle');
  });

  it('keeps a one-argument validator working, with no message', async() => {
    build({ columns: [{ validator: silentValidator }, {}] });

    hot.setDataAtCell(0, 0, 500);
    await flush();

    expect(hot.getCellMeta(0, 0).valid).toBe(false);
    expect(hot.getCellMeta(0, 0).invalidReason).toBeUndefined();
  });

  it('removes the message and the title when an `allowInvalid: false` rejection is canceled', async() => {
    build({ columns: [{ validator: titledQtyValidator, allowInvalid: false }, {}] });

    hot.setDataAtCell(0, 0, 500);
    await flush();

    expect(hot.getDataAtCell(0, 0)).toBe(10);
    expect(hot.getCellMeta(0, 0).valid).toBe(true);
    expect(hot.getCellMeta(0, 0)).not.toHaveProperty('invalidReason');
    expect(hot.getCellMeta(0, 0)).not.toHaveProperty('invalidReasonTitle');
  });

  it('passes the message to `postAfterValidate` as its sixth argument', async() => {
    const postAfterValidate = jest.fn();

    build({ columns: [{ validator: titledQtyValidator }, {}] });
    hot.addHook('postAfterValidate', postAfterValidate);

    hot.setDataAtCell(0, 0, 500);
    await flush();

    expect(postAfterValidate).toHaveBeenCalledTimes(1);
    expect(postAfterValidate.mock.calls[0][0]).toBe(false);
    expect(postAfterValidate.mock.calls[0][5]).toEqual({ title: 'Quantity', description: 'Qty must be 1 to 100' });
  });

  it('keeps the message and the title when `updateSettings` restates `columns`', async() => {
    build({ columns: [{ validator: titledQtyValidator }, {}] });

    hot.setDataAtCell(0, 0, 500);
    await flush();
    hot.updateSettings({ columns: [{ validator: titledQtyValidator }, {}] });

    expect(hot.getCellMeta(0, 0).valid).toBe(false);
    expect(hot.getCellMeta(0, 0).invalidReason).toBe('Qty must be 1 to 100');
    expect(hot.getCellMeta(0, 0).invalidReasonTitle).toBe('Quantity');
  });

  it('keeps no message on a cell that was invalid without one when `updateSettings` restates `columns`', async() => {
    build({ columns: [{ validator: silentValidator }, {}] });

    hot.setDataAtCell(0, 0, 500);
    await flush();
    hot.updateSettings({ columns: [{ validator: silentValidator }, {}] });

    expect(hot.getCellMeta(0, 0).valid).toBe(false);
    expect(hot.getCellMeta(0, 0)).not.toHaveProperty('invalidReason');
    expect(hot.getCellMeta(0, 0)).not.toHaveProperty('invalidReasonTitle');
  });

  it('keeps the message and the title when the meta cache resets', async() => {
    build({ columns: [{ validator: titledQtyValidator }, {}] });

    hot.setDataAtCell(0, 0, 500);
    await flush();
    hot.updateSettings({ type: 'numeric' });

    expect(hot.getCellMeta(0, 0).valid).toBe(false);
    expect(hot.getCellMeta(0, 0).invalidReason).toBe('Qty must be 1 to 100');
    expect(hot.getCellMeta(0, 0).invalidReasonTitle).toBe('Quantity');
  });

  it('removes the message and the title when `setCellMeta` marks the cell valid', async() => {
    build({ columns: [{ validator: titledQtyValidator }, {}] });

    hot.setDataAtCell(0, 0, 500);
    await flush();
    hot.setCellMeta(0, 0, 'valid', true);

    expect(hot.getCellMeta(0, 0)).not.toHaveProperty('invalidReason');
    expect(hot.getCellMeta(0, 0)).not.toHaveProperty('invalidReasonTitle');
  });

  it('removes the message and the title when `removeCellMeta` removes `valid`', async() => {
    build({ columns: [{ validator: titledQtyValidator }, {}] });

    hot.setDataAtCell(0, 0, 500);
    await flush();
    hot.removeCellMeta(0, 0, 'valid');

    expect(hot.getCellMeta(0, 0)).not.toHaveProperty('invalidReason');
    expect(hot.getCellMeta(0, 0)).not.toHaveProperty('invalidReasonTitle');
  });

  it('keeps the message when `setCellMeta` writes `valid: false` again', async() => {
    build({ columns: [{ validator: titledQtyValidator }, {}] });

    hot.setDataAtCell(0, 0, 500);
    await flush();
    hot.setCellMeta(0, 0, 'valid', false);

    expect(hot.getCellMeta(0, 0).invalidReason).toBe('Qty must be 1 to 100');
    expect(hot.getCellMeta(0, 0).invalidReasonTitle).toBe('Quantity');
  });

  it('keeps the message of the write that lands when an older write answers valid later', async() => {
    let answerOlderWrite;
    const heldValidValidator = (value, callback) => {
      if (Number(value) === 50) {
        answerOlderWrite = () => callback(true);
      } else {
        callback(false, { title: 'Quantity', description: 'Qty must be 1 to 100' });
      }
    };

    build({ columns: [{ validator: heldValidValidator }, {}] });

    hot.setDataAtCell(0, 0, 50);
    hot.setDataAtCell(0, 0, 500);
    await waitUntil(() => hot.getDataAtCell(0, 0) === 500);
    answerOlderWrite();
    await flush();

    expect(hot.getDataAtCell(0, 0)).toBe(500);
    expect(hot.getCellMeta(0, 0).valid).toBe(false);
    expect(hot.getCellMeta(0, 0).invalidReason).toBe('Qty must be 1 to 100');
    expect(hot.getCellMeta(0, 0).invalidReasonTitle).toBe('Quantity');
  });

  it('leaves no message on the cell when `setCellMeta(valid, true)` is undone, as undo does not restore `valid: false`', async() => {
    build({ columns: [{ validator: titledQtyValidator }, {}], undo: true });

    hot.setDataAtCell(0, 0, 500);
    await flush();
    hot.setCellMeta(0, 0, 'valid', true);
    hot.getPlugin('undoRedo').undo();

    expect(hot.getCellMeta(0, 0).valid).not.toBe(false);
    expect(hot.getCellMeta(0, 0)).not.toHaveProperty('invalidReason');
    expect(hot.getCellMeta(0, 0)).not.toHaveProperty('invalidReasonTitle');
  });

  it('leaves no message on the cell when `removeCellMeta(valid)` is undone, as undo does not restore `valid: false`', async() => {
    build({ columns: [{ validator: titledQtyValidator }, {}], undo: true });

    hot.setDataAtCell(0, 0, 500);
    await flush();
    hot.removeCellMeta(0, 0, 'valid');
    hot.getPlugin('undoRedo').undo();

    expect(hot.getCellMeta(0, 0).valid).not.toBe(false);
    expect(hot.getCellMeta(0, 0)).not.toHaveProperty('invalidReason');
    expect(hot.getCellMeta(0, 0)).not.toHaveProperty('invalidReasonTitle');
  });
});
