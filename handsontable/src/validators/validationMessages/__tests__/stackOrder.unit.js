import Handsontable from '../../../index';
import { TEST_LICENSE_KEY } from '../../../../test/helpers/licenseKey';

/**
 * The boxes of the demo page: the cell, the grid (it ends at 322), the viewport, the validation popup and the
 * comment box.
 */
const CELL = { left: 199, top: 178, width: 83, height: 29 };
const GRID = { left: 40, top: 120, width: 1100, height: 202 };
const VIEWPORT = { width: 1200, height: 1129 };
const POPUP_SIZE = { width: 280, height: 69 };
const COMMENT_SIZE = { width: 238, height: 91 };
const GAP = 4;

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
 * Reads where an element was written.
 *
 * @param {HTMLElement} element The element.
 * @returns {{ left: number, top: number }}
 */
function readPosition(element) {
  return { left: parseFloat(element.style.left), top: parseFloat(element.style.top) };
}

describe('ValidationMessages and Comments: the validation popup leads, the comment box stacks under it', () => {
  let container;
  let hot;
  let spies;
  let viewport;

  beforeAll(() => {
    document.elementFromPoint = () => null;
  });

  afterAll(() => {
    delete document.elementFromPoint;
  });

  beforeEach(() => {
    viewport = { innerWidth: window.innerWidth, innerHeight: window.innerHeight };
    Object.defineProperty(window, 'innerWidth', { configurable: true, value: VIEWPORT.width });
    Object.defineProperty(window, 'innerHeight', { configurable: true, value: VIEWPORT.height });
    spies = [
      jest.spyOn(Element.prototype, 'getBoundingClientRect').mockImplementation(function() {
        let box = { top: 0, left: 0, width: 0, height: 0 };

        if (this.tagName === 'TD') {
          box = CELL;
        } else if (hot && this === hot.rootElement) {
          box = GRID;
        } else if (this.classList.contains('htValidationMessage')) {
          box = {
            left: parseFloat(this.style.left) || 0,
            top: parseFloat(this.style.top) || 0,
            ...POPUP_SIZE,
          };
        }

        return {
          ...box,
          right: box.left + box.width,
          bottom: box.top + box.height,
          x: box.left,
          y: box.top,
          toJSON() {},
        };
      }),
      jest.spyOn(HTMLElement.prototype, 'offsetWidth', 'get').mockImplementation(function() {
        return this.classList.contains('htCommentTextArea') ? COMMENT_SIZE.width : 0;
      }),
      jest.spyOn(HTMLElement.prototype, 'offsetHeight', 'get').mockImplementation(function() {
        return this.classList.contains('htCommentTextArea') ? COMMENT_SIZE.height : 0;
      }),
    ];
    container = document.createElement('div');
    document.body.appendChild(container);
  });

  afterEach(() => {
    jest.useRealTimers();
    hot?.destroy();
    hot = null;
    container.remove();
    spies.forEach(spy => spy.mockRestore());
    Object.defineProperty(window, 'innerWidth', { configurable: true, value: viewport.innerWidth });
    Object.defineProperty(window, 'innerHeight', { configurable: true, value: viewport.innerHeight });
  });

  /**
   * Builds a grid with a comment on cell (0, 0) and, by default, an invalid value there.
   *
   * @param {*} [value=500] The value of cell (0, 0).
   */
  async function build(value = 500) {
    hot = new Handsontable(container, {
      data: [[value, 'a'], [20, 'b']],
      columns: [{ validator: qtyValidator }, {}],
      validationMessages: true,
      comments: true,
      cell: [{ row: 0, col: 0, comment: { value: 'A note' } }],
      licenseKey: TEST_LICENSE_KEY,
    });
    jest.spyOn(hot.stylesHandler, 'getResolvedLength')
      .mockImplementation(expression => (expression === 'var(--ht-gap-size)' ? GAP : null));
    hot.validateCells();
    await flush();
    jest.useFakeTimers({ doNotFake: ['queueMicrotask', 'requestAnimationFrame', 'cancelAnimationFrame'] });
  }

  /**
   * Returns the validation popup.
   *
   * @returns {HTMLElement}
   */
  function getPopup() {
    return document.querySelector('.htValidationMessage');
  }

  /**
   * Returns the comment box.
   *
   * @returns {HTMLElement}
   */
  function getCommentBox() {
    return document.querySelector('.htComments');
  }

  /**
   * Whether the comment box is shown.
   *
   * @returns {boolean}
   */
  function isCommentShown() {
    return getCommentBox().style.display === 'block';
  }

  /**
   * Moves the pointer onto a cell and lets the shared display delay pass.
   *
   * @param {number} row Visual row index.
   * @param {number} col Visual column index.
   */
  function hover(row, col) {
    hot.getCell(row, col).dispatchEvent(new MouseEvent('mouseover', { bubbles: true, clientX: 5, clientY: 5 }));
    jest.advanceTimersByTime(250);
  }

  /**
   * Makes the value of cell (0, 0) valid, and lets the validation and the render that follows it run.
   */
  function fixValue() {
    hot.setDataAtCell(0, 0, 50);
    jest.runOnlyPendingTimers();
  }

  const AT_CELL = { left: CELL.left + CELL.width, top: CELL.top };
  const UNDER_POPUP = { left: CELL.left + CELL.width, top: CELL.top + POPUP_SIZE.height + GAP };

  it('opens both on a hover: the validation popup at the cell, the comment box under it a gap apart', async() => {
    await build();
    hover(0, 0);

    expect(getPopup().hidden).toBe(false);
    expect(isCommentShown()).toBe(true);
    expect(readPosition(getPopup())).toEqual(AT_CELL);
    expect(readPosition(getCommentBox())).toEqual(UNDER_POPUP);
  });

  it('opens both at once on focus, in the same order', async() => {
    await build();
    hot.listen();
    hot.selectCell(0, 0);

    expect(readPosition(getPopup())).toEqual(AT_CELL);
    expect(readPosition(getCommentBox())).toEqual(UNDER_POPUP);
  });

  it('keeps the cell position for a comment alone', async() => {
    await build(50);
    hover(0, 0);

    expect(getPopup().hidden).toBe(true);
    expect(readPosition(getCommentBox())).toEqual(AT_CELL);
  });

  it('moves the comment box back to the cell when the validation popup hides', async() => {
    await build();
    hover(0, 0);
    fixValue();
    await flush();

    expect(getPopup().hidden).toBe(true);
    expect(isCommentShown()).toBe(true);
    expect(readPosition(getCommentBox())).toEqual(AT_CELL);
  });

  it('keeps the validation popup where it is when the comment box hides', async() => {
    await build();
    hover(0, 0);
    hot.getPlugin('comments').hide();
    await flush();

    expect(getPopup().hidden).toBe(false);
    expect(readPosition(getPopup())).toEqual(AT_CELL);
  });

  it('leaves a comment being edited where it is when the validation popup hides', async() => {
    await build();
    hover(0, 0);

    const comments = hot.getPlugin('comments');

    comments.focusEditor();
    fixValue();
    await flush();

    expect(getPopup().hidden).toBe(true);
    expect(document.activeElement).toBe(comments.getEditorInputElement());
    expect(readPosition(getCommentBox())).toEqual(UNDER_POPUP);
  });
});
