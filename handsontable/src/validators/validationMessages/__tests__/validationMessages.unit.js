import HyperFormula from 'hyperformula';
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
  });

  describe('the popup', () => {
    const POPUP_SIZE = { width: 120, height: 30 };
    let rects;
    let commentRect;
    let rectSpy;

    beforeAll(() => {
      document.elementFromPoint = () => null;
    });

    afterAll(() => {
      delete document.elementFromPoint;
    });

    beforeEach(() => {
      rects = new Map();
      commentRect = { top: 0, left: 0, width: 0, height: 0 };
      rectSpy = jest.spyOn(Element.prototype, 'getBoundingClientRect').mockImplementation(function() {
        let box = rects.get(this) ?? { top: 0, left: 0, width: 0, height: 0 };

        if (this.classList.contains('htValidationMessage')) {
          box = { top: 0, left: 0, ...POPUP_SIZE };
        } else if (this.classList.contains('htComments')) {
          box = commentRect;
        } else if (hot && this === hot.rootElement) {
          box = { top: 0, left: 0, width: 1024, height: 768 };
        }

        return {
          ...box,
          right: box.left + box.width,
          bottom: box.top + box.height,
          x: box.left,
          y: box.top,
          toJSON() {},
        };
      });
    });

    afterEach(() => {
      rectSpy.mockRestore();
      jest.useRealTimers();
    });

    /**
     * The delay the popup waits on a pointer enter and a pointer leave: the Comments defaults.
     */
    const POINTER_DELAY = 250;

    /**
     * Returns the message element of the popup.
     *
     * @returns {HTMLElement}
     */
    function getMessageElement() {
      return getPopup().querySelector('.htValidationMessage__message');
    }

    /**
     * Builds a grid with invalid values in column A: `500` at row 0 and `600` at row 1, both rejected by
     * `qtyValidator`, and `20` at row 2, which is valid.
     *
     * @param {object} [settings] The settings merged over the defaults.
     * @returns {Promise<Handsontable>}
     */
    async function buildInvalid(settings = {}) {
      build({
        data: [[500, 'a'], [600, 'b'], [20, 'c']],
        columns: [{ validator: qtyValidator }, {}],
        ...settings,
      });
      hot.validateCells();
      await flush();
      useFakeTimers();

      return hot;
    }

    /**
     * Replaces the timers, once the validators answered: their answers wait on timers of their own.
     */
    function useFakeTimers() {
      jest.useFakeTimers({ doNotFake: ['queueMicrotask', 'requestAnimationFrame', 'cancelAnimationFrame'] });
    }

    /**
     * Makes the cell report a box.
     *
     * @param {number} row The visual row index.
     * @param {number} col The visual column index.
     * @param {object} box The box: `top`, `left`, `width`, `height`.
     */
    function setCellRect(row, col, box) {
      rects.set(hot.getCell(row, col), box);
    }

    /**
     * Reads where the popup was written.
     *
     * @returns {{ left: number, top: number }}
     */
    function getPopupPosition() {
      return { left: parseFloat(getPopup().style.left), top: parseFloat(getPopup().style.top) };
    }

    /**
     * Fires a pointer or a focus event on an element. After a pointer event, the time the popup waits on a
     * pointer enter or leave passes.
     *
     * @param {Element} element The element.
     * @param {string} type The event type.
     * @param {Element|null} [relatedTarget] The element the pointer or the focus comes from or goes to.
     */
    function fire(element, type, relatedTarget = null) {
      fireNow(element, type, relatedTarget);

      if (type.startsWith('mouse')) {
        jest.advanceTimersByTime(POINTER_DELAY);
      }
    }

    /**
     * Fires a pointer or a focus event on an element, and lets no time pass.
     *
     * @param {Element} element The element.
     * @param {string} type The event type.
     * @param {Element|null} [relatedTarget] The element the pointer or the focus comes from or goes to.
     */
    function fireNow(element, type, relatedTarget = null) {
      const EventClass = type.startsWith('focus') ? FocusEvent : MouseEvent;

      element.dispatchEvent(new EventClass(type, { bubbles: true, relatedTarget }));
    }

    /**
     * Fires Escape on the window, as a real key press reaches it first in the capture phase.
     *
     * @returns {KeyboardEvent}
     */
    function pressEscape() {
      const event = new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true });

      document.body.dispatchEvent(event);

      return event;
    }

    it('is a tooltip with an id, and the cell keeps its own aria-invalid', async() => {
      await buildInvalid();

      expect(getPopup().getAttribute('role')).toBe('tooltip');
      expect(getPopup().id).toBe(`${hot.guid}-validation-message`);
      expect(getPopup().hasAttribute('aria-hidden')).toBe(false);
      expect(getDescriptionTexts(hot.getCell(0, 0))).toEqual([]);
    });

    describe('the pointer and the focus', () => {
      it('opens on mouseover and closes on mouseout', async() => {
        await buildInvalid();
        const TD = hot.getCell(0, 0);

        fire(TD, 'mouseover');

        expect(getPopup().hidden).toBe(false);
        expect(getMessageElement().textContent).toBe('Qty must be 1 to 100');
        expect(getValidationMessages(hot).getVisibleMessage())
          .toEqual({ row: 0, col: 0, message: 'Qty must be 1 to 100' });

        fire(TD, 'mouseout', document.body);

        expect(getPopup().hidden).toBe(true);
      });

      it('opens on focusin and closes on focusout', async() => {
        await buildInvalid();
        const TD = hot.getCell(0, 0);

        fire(TD, 'focusin');

        expect(getPopup().hidden).toBe(false);

        fire(TD, 'focusout', document.body);

        expect(getPopup().hidden).toBe(true);
      });

      it('opens nothing for a valid cell or a header', async() => {
        await buildInvalid({ colHeaders: true });

        fire(hot.getCell(0, 1), 'mouseover');
        fire(hot.getCell(-1, 0), 'focusin');

        expect(getPopup().hidden).toBe(true);
      });

      it('moves to the other cell when the focus moves between two invalid cells', async() => {
        await buildInvalid();
        hot.setCellMeta(1, 0, 'invalidReason', 'Second message');

        fire(hot.getCell(0, 0), 'focusin');
        fire(hot.getCell(0, 0), 'focusout', hot.getCell(1, 0));
        fire(hot.getCell(1, 0), 'focusin', hot.getCell(0, 0));

        expect(getPopup().hidden).toBe(false);
        expect(getValidationMessages(hot).getVisibleMessage())
          .toEqual({ row: 1, col: 0, message: 'Second message' });
      });

      it('stays open on focusout into the popup', async() => {
        await buildInvalid();
        const TD = hot.getCell(0, 0);

        fire(TD, 'focusin');
        fire(TD, 'focusout', getPopup());

        expect(getPopup().hidden).toBe(false);

        fire(getPopup(), 'focusout', document.body);

        expect(getPopup().hidden).toBe(true);
      });

      it('stays open when the mouse moves onto the popup, and closes when it leaves the popup', async() => {
        await buildInvalid();
        const TD = hot.getCell(0, 0);

        fire(TD, 'mouseover');
        fire(TD, 'mouseout', getPopup().firstChild);

        expect(getPopup().hidden).toBe(false);

        fire(getPopup(), 'mouseout', TD);

        expect(getPopup().hidden).toBe(false);

        fire(getPopup(), 'mouseout', document.body);

        expect(getPopup().hidden).toBe(true);
      });

      it('stays open on mouseout while the cell keeps the focus', async() => {
        await buildInvalid();
        const TD = hot.getCell(0, 0);

        fire(TD, 'focusin');
        fire(TD, 'mouseover');
        fire(TD, 'mouseout', document.body);

        expect(getPopup().hidden).toBe(false);
      });

      it('stays open on unrelated focus moves while the pointer rests on the cell', async() => {
        await buildInvalid();
        const TD = hot.getCell(0, 0);

        fire(TD, 'mouseover');
        fire(hot.getCell(0, 1), 'focusin');
        fire(hot.getCell(0, 1), 'focusout', document.body);

        expect(getPopup().hidden).toBe(false);
      });

      it('re-anchors to the focused cell when the pointer leaves another invalid cell, and back', async() => {
        await buildInvalid();

        fire(hot.getCell(0, 0), 'focusin');
        fire(hot.getCell(1, 0), 'mouseover');

        expect(getValidationMessages(hot).getVisibleMessage().row).toBe(1);

        fire(hot.getCell(1, 0), 'mouseout', document.body);

        expect(getValidationMessages(hot).getVisibleMessage().row).toBe(0);

        fire(hot.getCell(1, 0), 'mouseover');
        fire(hot.getCell(0, 0), 'focusout', document.body);

        expect(getValidationMessages(hot).getVisibleMessage().row).toBe(1);
      });

      it('keeps the comment box of the same cell open while the pointer is on the popup', async() => {
        await buildInvalid({
          comments: true,
          cell: [{ row: 0, col: 0, comment: { value: 'A note' } }],
        });
        const comments = hot.getPlugin('comments');

        comments.showAtCell(0, 0);
        fire(hot.getCell(0, 0), 'mouseover');
        fire(hot.getCell(0, 0), 'mouseout', getPopup());
        fire(getPopup(), 'mouseover', hot.getCell(0, 0));
        jest.advanceTimersByTime(1000);

        expect(getPopup().hidden).toBe(false);
        expect(comments.getEditorInputElement().closest('.htComments').style.display).toBe('block');
      });
    });

    describe('the hover timing', () => {
      it('opens after the Comments default display delay on a pointer enter', async() => {
        await buildInvalid();

        fireNow(hot.getCell(0, 0), 'mouseover');
        jest.advanceTimersByTime(249);

        expect(getPopup().hidden).toBe(true);

        jest.advanceTimersByTime(1);

        expect(getPopup().hidden).toBe(false);
      });

      it('waits the displayDelay of the Comments plugin when it is on', async() => {
        await buildInvalid({ comments: { displayDelay: 600 } });

        fireNow(hot.getCell(0, 0), 'mouseover');
        jest.advanceTimersByTime(599);

        expect(getPopup().hidden).toBe(true);

        jest.advanceTimersByTime(1);

        expect(getPopup().hidden).toBe(false);
      });

      it('opens nothing when the pointer leaves before the delay', async() => {
        await buildInvalid();

        fireNow(hot.getCell(0, 0), 'mouseover');
        jest.advanceTimersByTime(100);
        fireNow(hot.getCell(0, 0), 'mouseout', document.body);
        jest.advanceTimersByTime(1000);

        expect(getPopup().hidden).toBe(true);
      });

      it('opens at once on focusin, as the selected cell gets the focus', async() => {
        await buildInvalid();

        fireNow(hot.getCell(0, 0), 'focusin');

        expect(getPopup().hidden).toBe(false);
      });

      it('closes after the Comments hide delay once the pointer left, and stays when it comes back in time', async() => {
        await buildInvalid();
        const TD = hot.getCell(0, 0);

        fire(TD, 'mouseover');
        fireNow(TD, 'mouseout', document.body);
        jest.advanceTimersByTime(249);

        expect(getPopup().hidden).toBe(false);

        fireNow(TD, 'mouseover', document.body);
        jest.advanceTimersByTime(1000);

        expect(getPopup().hidden).toBe(false);

        fireNow(TD, 'mouseout', document.body);
        jest.advanceTimersByTime(250);

        expect(getPopup().hidden).toBe(true);
      });

      it('stays open while the pointer crosses the gap from the popup to the stacked comment box', async() => {
        await buildInvalid({
          comments: true,
          cell: [{ row: 0, col: 0, comment: { value: 'A note' } }],
        });
        const comments = hot.getPlugin('comments');
        const commentBox = comments.getEditorInputElement().closest('.htComments');

        comments.showAtCell(0, 0);
        fire(hot.getCell(0, 0), 'mouseover');
        fire(hot.getCell(0, 0), 'mouseout', getPopup());
        fireNow(getPopup(), 'mouseout', hot.getCell(0, 1));
        jest.advanceTimersByTime(100);
        fireNow(commentBox, 'mouseover', hot.getCell(0, 1));
        jest.advanceTimersByTime(1000);

        expect(getPopup().hidden).toBe(false);
      });
    });

    describe('the content', () => {
      it('shows the translated title, then the message under it', async() => {
        await buildInvalid();

        fire(hot.getCell(0, 0), 'mouseover');

        const [title, message] = getPopup().children;

        expect(title.className).toBe('htValidationMessage__title');
        expect(title.textContent).toBe(hot.getTranslatedPhrase('ValidationMessages:title'));
        expect(title.textContent).toBe('Error');
        expect(message.className).toBe('htValidationMessage__message');
        expect(message.textContent).toBe('Qty must be 1 to 100');
        expect(getPopup().textContent).toBe('ErrorQty must be 1 to 100');
        expect(hot.getCell(0, 0).getAttribute('aria-errormessage')).toBe(getPopup().id);
      });
    });

    describe('the title', () => {
      it('shows the title of the message in place of the translated phrase', async() => {
        await buildInvalid({ columns: [{ validator: titledQtyValidator }, {}] });

        fire(hot.getCell(0, 0), 'mouseover');

        const [title, message] = getPopup().children;

        expect(title.textContent).toBe('Quantity');
        expect(message.textContent).toBe('Qty must be 1 to 100');
      });

      it('falls back to the translated phrase when the message has no title', async() => {
        await buildInvalid({
          columns: [{ validator: silentValidator, validationMessage: { description: 'Enter a quantity' } }, {}],
        });

        fire(hot.getCell(0, 0), 'mouseover');

        const [title, message] = getPopup().children;

        expect(title.textContent).toBe(hot.getTranslatedPhrase('ValidationMessages:title'));
        expect(message.textContent).toBe('Enter a quantity');
      });

      it('goes back to the translated phrase when the popup moves to a cell without a title', async() => {
        await buildInvalid({
          columns: [
            { validator: titledQtyValidator },
            { validator: silentValidator, validationMessage: 'Enter a price' },
          ],
          data: [[500, 500], [20, 'b'], [20, 'c']],
        });

        fire(hot.getCell(0, 0), 'focusin');

        expect(getPopup().children[0].textContent).toBe('Quantity');

        fire(hot.getCell(0, 1), 'focusin', hot.getCell(0, 0));

        expect(getPopup().children[0].textContent).toBe('Error');
        expect(getMessageElement().textContent).toBe('Enter a price');
      });

      it('shows the title of a rejected edit under allowInvalid: false', async() => {
        build({ columns: [{ validator: titledQtyValidator, allowInvalid: false }, {}] });
        setCellRect(0, 0, { top: 100, left: 100, width: 50, height: 23 });
        hot.selectCell(0, 0);

        const editor = hot.getActiveEditor();

        editor.beginEditing();
        editor.setValue('500');
        editor.finishEditing();
        await flush();

        expect(editor.isOpened()).toBe(true);
        expect(getPopup().hidden).toBe(false);
        expect(getPopup().children[0].textContent).toBe('Quantity');
        expect(getMessageElement().textContent).toBe('Qty must be 1 to 100');
        expect(hot.getCellMeta(0, 0)).not.toHaveProperty('invalidReasonTitle');
      });
    });

    describe('aria-errormessage', () => {
      it('points the anchored cell at the popup and clears it on close', async() => {
        await buildInvalid();
        const TD = hot.getCell(0, 0);

        fire(TD, 'mouseover');

        expect(TD.getAttribute('aria-errormessage')).toBe(getPopup().id);
        expect(TD.getAttribute('aria-invalid')).toBe('true');

        fire(TD, 'mouseout', document.body);

        expect(TD.hasAttribute('aria-errormessage')).toBe(false);
      });

      it('moves the link when the popup moves to another cell', async() => {
        await buildInvalid();

        fire(hot.getCell(0, 0), 'mouseover');
        fire(hot.getCell(0, 0), 'mouseout', hot.getCell(1, 0));
        fire(hot.getCell(1, 0), 'mouseover', hot.getCell(0, 0));

        expect(hot.getCell(0, 0).hasAttribute('aria-errormessage')).toBe(false);
        expect(hot.getCell(1, 0).getAttribute('aria-errormessage')).toBe(getPopup().id);
      });

      it('writes the link again on a repaint, only on the anchored cell', async() => {
        await buildInvalid();

        fire(hot.getCell(0, 0), 'mouseover');
        hot.getCell(0, 0).removeAttribute('aria-errormessage');
        hot.getCell(1, 0).setAttribute('aria-errormessage', getPopup().id);
        hot.markAllCellsChanged();
        hot.render();

        expect(hot.getCell(0, 0).getAttribute('aria-errormessage')).toBe(getPopup().id);
        expect(hot.getCell(1, 0).hasAttribute('aria-errormessage')).toBe(false);
      });
    });

    describe('Escape', () => {
      it('closes the popup, consumes the key, and clears the link', async() => {
        await buildInvalid();
        const TD = hot.getCell(0, 0);

        fire(TD, 'mouseover');

        const event = pressEscape();

        expect(getPopup().hidden).toBe(true);
        expect(event.defaultPrevented).toBe(true);
        expect(TD.hasAttribute('aria-errormessage')).toBe(false);
      });

      it('is ignored when no popup is shown', async() => {
        await buildInvalid();

        expect(pressEscape().defaultPrevented).toBe(false);
      });

      it('is ignored while an IME composes', async() => {
        await buildInvalid();
        fire(hot.getCell(0, 0), 'mouseover');

        const event = new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, isComposing: true });

        document.body.dispatchEvent(event);

        expect(getPopup().hidden).toBe(false);
      });

      it('keeps the popup closed until the pointer and the focus leave the cell', async() => {
        await buildInvalid();
        const TD = hot.getCell(0, 0);

        fire(TD, 'focusin');
        fire(TD, 'mouseover');
        pressEscape();
        fire(TD, 'mouseover');

        expect(getPopup().hidden).toBe(true);

        fire(TD, 'mouseout', document.body);
        fire(TD, 'mouseover');

        expect(getPopup().hidden).toBe(true);

        fire(TD, 'mouseout', document.body);
        fire(TD, 'focusout', document.body);
        fire(TD, 'mouseover');

        expect(getPopup().hidden).toBe(false);
      });

      it('closes a stale popup when the pointer returns to the dismissed cell', async() => {
        await buildInvalid();

        fire(hot.getCell(0, 0), 'focusin');
        pressEscape();
        fire(hot.getCell(1, 0), 'mouseover');

        expect(getPopup().hidden).toBe(false);

        fire(hot.getCell(1, 0), 'mouseout', hot.getCell(0, 0));
        fire(hot.getCell(0, 0), 'mouseover', hot.getCell(1, 0));

        expect(getPopup().hidden).toBe(true);
      });

      it('closes instead of re-anchoring to the dismissed cell', async() => {
        await buildInvalid();

        fire(hot.getCell(0, 0), 'focusin');
        pressEscape();
        fire(hot.getCell(1, 0), 'mouseover');

        expect(getValidationMessages(hot).getVisibleMessage().row).toBe(1);

        fire(hot.getCell(1, 0), 'mouseout', document.body);

        expect(getPopup().hidden).toBe(true);
      });

      it('leaves Escape to an open cell editor', async() => {
        await buildInvalid();
        hot.selectCell(0, 0);
        fire(hot.getCell(0, 0), 'mouseover');
        hot.listen();
        hot.getActiveEditor().beginEditing();
        pressEscape();

        expect(hot.getActiveEditor().isOpened()).toBe(false);
        expect(getPopup().hidden).toBe(false);
      });

      it('leaves Escape to a focused element outside the grid', async() => {
        await buildInvalid();
        const input = document.createElement('input');

        document.body.appendChild(input);
        fire(hot.getCell(0, 0), 'mouseover');
        input.focus();

        const event = pressEscape();

        expect(event.defaultPrevented).toBe(false);
        expect(getPopup().hidden).toBe(false);
        input.remove();
      });
    });

    describe('the placement', () => {
      it('opens at the inline end of the cell, top-aligned with it, in an LTR grid', async() => {
        await buildInvalid();
        setCellRect(0, 0, { top: 100, left: 100, width: 50, height: 23 });

        fire(hot.getCell(0, 0), 'mouseover');

        expect(getPopupPosition()).toEqual({ left: 150, top: 100 });
      });

      it('flips to the inline start of the cell when it does not fit inside the grid', async() => {
        await buildInvalid();
        setCellRect(0, 0, { top: 100, left: 950, width: 50, height: 23 });

        fire(hot.getCell(0, 0), 'mouseover');

        expect(getPopupPosition()).toEqual({ left: 950 - POPUP_SIZE.width, top: 100 });
      });

      it('opens on the left of the cell in an RTL grid', async() => {
        await buildInvalid({ layoutDirection: 'rtl' });
        setCellRect(0, 0, { top: 100, left: 400, width: 50, height: 23 });

        fire(hot.getCell(0, 0), 'mouseover');

        expect(getPopupPosition()).toEqual({ left: 400 - POPUP_SIZE.width, top: 100 });
      });

      it('stays inside the grid box, 12px from its bottom edge', async() => {
        await buildInvalid();
        setCellRect(0, 0, { top: 750, left: 100, width: 50, height: 23 });

        fire(hot.getCell(0, 0), 'mouseover');

        expect(getPopupPosition()).toEqual({ left: 150, top: 768 - POPUP_SIZE.height - 12 });
      });

      it('places the popup again on a scroll, in one animation frame', async() => {
        await buildInvalid();
        const frames = [];
        const rafSpy = jest.spyOn(window, 'requestAnimationFrame').mockImplementation((callback) => {
          frames.push(callback);

          return frames.length;
        });

        try {
          setCellRect(0, 0, { top: 100, left: 100, width: 50, height: 23 });
          fire(hot.getCell(0, 0), 'mouseover');
          setCellRect(0, 0, { top: 60, left: 100, width: 50, height: 23 });
          window.dispatchEvent(new Event('scroll'));
          document.dispatchEvent(new Event('scroll'));

          expect(frames.length).toBe(1);

          frames[0]();

          expect(getPopupPosition()).toEqual({ left: 150, top: 60 });
        } finally {
          rafSpy.mockRestore();
        }
      });

      it('keeps the cell position while the comment box of the same cell is shown, which stacks under it', async() => {
        await buildInvalid({
          comments: true,
          cell: [{ row: 0, col: 0, comment: { value: 'A note' } }],
        });
        setCellRect(0, 0, { top: 100, left: 100, width: 50, height: 23 });
        commentRect = { top: 100, left: 150, width: 200, height: 90 };

        fire(hot.getCell(0, 0), 'mouseover');
        hot.getPlugin('comments').showAtCell(0, 0);
        await flush();

        expect(getPopupPosition()).toEqual({ left: 150, top: 100 });

        hot.getPlugin('comments').hide();
        await flush();

        expect(getPopupPosition()).toEqual({ left: 150, top: 100 });
      });

      it('does not stack under the comment box of another cell', async() => {
        await buildInvalid({
          comments: true,
          cell: [{ row: 1, col: 0, comment: { value: 'A note' } }],
        });
        setCellRect(0, 0, { top: 100, left: 100, width: 50, height: 23 });
        commentRect = { top: 123, left: 150, width: 200, height: 90 };

        hot.getPlugin('comments').showAtCell(1, 0);
        fire(hot.getCell(0, 0), 'mouseover');

        expect(getPopupPosition()).toEqual({ left: 150, top: 100 });
      });
    });

    describe('a rejected edit under allowInvalid: false', () => {
      it('anchors to the edited cell while the editor stays open, and closes on cancel', async() => {
        build({ columns: [{ validator: qtyValidator, allowInvalid: false }, {}] });
        setCellRect(0, 0, { top: 100, left: 100, width: 50, height: 23 });
        hot.selectCell(0, 0);

        const editor = hot.getActiveEditor();

        editor.beginEditing();
        editor.setValue('500');
        editor.finishEditing();
        await flush();

        expect(editor.isOpened()).toBe(true);
        expect(hot.getDataAtCell(0, 0)).toBe(10);
        expect(getPopup().hidden).toBe(false);
        expect(getMessageElement().textContent).toBe('Qty must be 1 to 100');
        expect(getPopupPosition()).toEqual({ left: 150, top: 100 });
        expect(hot.getCell(0, 0).getAttribute('aria-errormessage')).toBe(getPopup().id);

        hot.listen();
        pressEscape();
        await flush();

        expect(editor.isOpened()).toBe(false);
        expect(getPopup().hidden).toBe(true);
        expect(hot.getCell(0, 0).hasAttribute('aria-errormessage')).toBe(false);
        expect(getValidationMessages(hot).getMessage(0, 0)).toBeNull();
      });

      it('does not leave for the pointer while the edit is rejected', async() => {
        build({ columns: [{ validator: qtyValidator, allowInvalid: false }, {}] });
        hot.selectCell(0, 0);

        const editor = hot.getActiveEditor();

        editor.beginEditing();
        editor.setValue('500');
        editor.finishEditing();
        await flush();
        useFakeTimers();

        fire(hot.getCell(0, 0), 'mouseout', document.body);

        expect(getPopup().hidden).toBe(false);
      });
    });

    describe('a formula error cell', () => {
      it('opens no popup, even when the validator rejected the value', async() => {
        build({
          data: [[1, '=1/0'], [2, '=A2*2']],
          formulas: { engine: HyperFormula },
          columns: [{}, { validator: (value, callback) => callback(false, 'Not allowed') }],
        });

        hot.validateCells();
        await flush();
        useFakeTimers();

        expect(hot.getCellMeta(0, 1).valid).toBe(false);
        expect(hot.getCellMeta(1, 1).valid).toBe(false);

        fire(hot.getCell(0, 1), 'mouseover');

        expect(getPopup().hidden).toBe(true);

        fire(hot.getCell(1, 1), 'mouseover');

        expect(getPopup().hidden).toBe(false);
        expect(getMessageElement().textContent).toBe('Not allowed');
      });
    });

    it('removes the popup and the link when the plugin is disabled', async() => {
      await buildInvalid();
      fire(hot.getCell(0, 0), 'mouseover');
      hot.updateSettings({ validationMessages: false });

      expect(getPopup()).toBeNull();
      expect(hot.getCell(0, 0).hasAttribute('aria-errormessage')).toBe(false);
    });

    describe('the core lifecycle', () => {
      it('is created by core and stays off while the option is left at its default', async() => {
        await buildInvalid({ validationMessages: undefined });
        fire(hot.getCell(0, 0), 'mouseover');

        expect(getValidationMessages(hot).isEnabled()).toBe(false);
        expect(getPopup()).toBeNull();
        expect(hot.getCell(0, 0).hasAttribute('aria-errormessage')).toBe(false);
      });

      it('turns on through updateSettings, and off again with no listener left', async() => {
        await buildInvalid({ validationMessages: false });
        hot.updateSettings({ validationMessages: true });
        fire(hot.getCell(0, 0), 'mouseover');

        expect(getPopup().hidden).toBe(false);

        hot.updateSettings({ validationMessages: false });

        expect(getValidationMessages(hot).isEnabled()).toBe(false);
        expect(getValidationMessages(hot).eventManager.context.eventListeners).toEqual([]);
        expect(getPopup()).toBeNull();

        fire(hot.getCell(1, 0), 'mouseover');

        expect(getPopup()).toBeNull();
      });

      it('keeps one popup when the option is set on again', async() => {
        await buildInvalid();
        hot.updateSettings({ validationMessages: true });
        fire(hot.getCell(0, 0), 'mouseover');

        expect(document.querySelectorAll('.htValidationMessage').length).toBe(1);
      });

      it('removes the popup and forgets the grid on destroy', async() => {
        await buildInvalid();
        fire(hot.getCell(0, 0), 'mouseover');
        const grid = hot;

        hot.destroy();
        hot = null;

        expect(getPopup()).toBeNull();
        expect(getValidationMessages(grid)).toBeUndefined();
      });
    });
  });
});
