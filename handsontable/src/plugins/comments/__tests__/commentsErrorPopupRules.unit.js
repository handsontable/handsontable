import Handsontable from '../../../index';
import { TEST_LICENSE_KEY } from '../../../../test/helpers/licenseKey';

/**
 * The size the comment field reports: jsdom lays nothing out.
 */
const EDITOR_SIZE = { width: 240, height: 88 };

describe('Comments: the editor follows the Formula Builder error popup rules', () => {
  let container;
  let hot;
  let cellRect;
  let rootRect;
  let rectSpy;
  let widthSpy;
  let heightSpy;

  beforeAll(() => {
    Object.defineProperty(document, 'elementFromPoint', { configurable: true, value: () => null });
  });

  afterAll(() => {
    delete document.elementFromPoint;
  });

  beforeEach(() => {
    cellRect = { top: 100, left: 100, width: 50, height: 23 };
    rootRect = { top: 0, left: 0, width: 1024, height: 768 };
    rectSpy = jest.spyOn(Element.prototype, 'getBoundingClientRect').mockImplementation(function() {
      let box = { top: 0, left: 0, width: 0, height: 0 };

      if (this.tagName === 'TD') {
        box = cellRect;
      } else if (hot && this === hot.rootElement) {
        box = rootRect;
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
    widthSpy = jest.spyOn(HTMLElement.prototype, 'offsetWidth', 'get').mockImplementation(function() {
      return this.classList.contains('htCommentTextArea') ? EDITOR_SIZE.width : 0;
    });
    heightSpy = jest.spyOn(HTMLElement.prototype, 'offsetHeight', 'get').mockImplementation(function() {
      return this.classList.contains('htCommentTextArea') ? EDITOR_SIZE.height : 0;
    });
    container = document.createElement('div');
    document.body.appendChild(container);
  });

  afterEach(() => {
    jest.useRealTimers();
    hot?.destroy();
    hot = null;
    container.remove();
    rectSpy.mockRestore();
    widthSpy.mockRestore();
    heightSpy.mockRestore();
  });

  /**
   * Builds a grid with a comment on cell (0, 1).
   *
   * @param {object} [settings] Extra settings.
   */
  function build(settings = {}) {
    hot = new Handsontable(container, {
      data: [['a', 'b'], ['c', 'd']],
      comments: true,
      cell: [{ row: 0, col: 1, comment: { value: 'A note' } }],
      licenseKey: TEST_LICENSE_KEY,
      ...settings,
    });
  }

  /**
   * Returns the comment box.
   *
   * @returns {HTMLElement}
   */
  function getBox() {
    return document.querySelector('.htComments');
  }

  /**
   * Returns where the comment box is written.
   *
   * @returns {{ left: number, top: number }}
   */
  function getPosition() {
    return { left: parseFloat(getBox().style.left), top: parseFloat(getBox().style.top) };
  }

  /**
   * Whether the comment box is on screen.
   *
   * @returns {boolean}
   */
  function isVisible() {
    return getBox().style.display === 'block';
  }

  /**
   * Moves the pointer onto an element.
   *
   * @param {HTMLElement} element The element under the pointer.
   */
  function hover(element) {
    element.dispatchEvent(new MouseEvent('mouseover', { bubbles: true, clientX: 5, clientY: 5 }));
  }

  /**
   * Presses Escape on an element and returns the event.
   *
   * @param {HTMLElement} [target] The element the key is pressed on.
   * @returns {KeyboardEvent}
   */
  function pressEscape(target = document.body) {
    const event = new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true });

    target.dispatchEvent(event);

    return event;
  }

  /**
   * Moves the browser focus to a cell, as the grid does for the highlighted cell of a selection.
   *
   * @param {number} row Visual row index.
   * @param {number} col Visual column index.
   */
  function focusCell(row, col) {
    const TD = hot.getCell(row, col);

    TD.tabIndex = -1;
    TD.focus();
  }

  describe('placement', () => {
    it('opens top-aligned with the cell at its inline end', () => {
      build();
      hot.getPlugin('comments').showAtCell(0, 1);

      expect(getPosition()).toEqual({ left: 150, top: 100 });
    });

    it('flips to the inline start when it does not fit at the inline end', () => {
      build();
      cellRect = { ...cellRect, left: 900 };
      hot.getPlugin('comments').showAtCell(0, 1);

      expect(getPosition()).toEqual({ left: 900 - EDITOR_SIZE.width, top: 100 });
    });

    it('is kept 12px inside the grid box when it overflows its bottom edge', () => {
      build();
      cellRect = { ...cellRect, top: 740 };
      hot.getPlugin('comments').showAtCell(0, 1);

      expect(getPosition()).toEqual({ left: 150, top: 768 - EDITOR_SIZE.height - 12 });
    });

    it('stays inside the grid box, not the whole window', () => {
      build();
      rootRect = { top: 0, left: 0, width: 400, height: 300 };
      cellRect = { ...cellRect, left: 300 };
      hot.getPlugin('comments').showAtCell(0, 1);

      expect(getPosition()).toEqual({ left: 300 - EDITOR_SIZE.width, top: 100 });
    });

    it('opens at the inline start of the cell under RTL, and flips to its inline end when there is no room', () => {
      build({ layoutDirection: 'rtl' });
      cellRect = { ...cellRect, left: 500 };
      hot.getPlugin('comments').showAtCell(0, 1);

      expect(getPosition()).toEqual({ left: 500 - EDITOR_SIZE.width, top: 100 });

      hot.getPlugin('comments').hide();
      cellRect = { ...cellRect, left: 100 };
      hot.getPlugin('comments').showAtCell(0, 1);

      expect(getPosition()).toEqual({ left: 150, top: 100 });
    });

    it('takes the viewport as its limit when it is larger than the grid box', () => {
      build();
      rootRect = { top: 0, left: 0, width: 1024, height: 100 };
      cellRect = { ...cellRect, top: 50 };
      hot.getPlugin('comments').showAtCell(0, 1);

      expect(getPosition()).toEqual({ left: 150, top: 50 });
      expect(hot.getPlugin('comments').getEditorInputElement().style.height).toBe('');
    });

    it('caps its size to the room inside the viewport, and keeps the saved size in the cell meta', () => {
      const { innerHeight } = window;

      build();
      rootRect = { top: 0, left: 0, width: 1024, height: 100 };
      Object.defineProperty(window, 'innerHeight', { configurable: true, value: 100 });

      try {
        hot.getPlugin('comments').showAtCell(0, 1);

        expect(hot.getPlugin('comments').getEditorInputElement().style.height).toBe('76px');
        expect(hot.getPlugin('comments').getCommentMeta(0, 1, 'style')).toBeUndefined();
      } finally {
        Object.defineProperty(window, 'innerHeight', { configurable: true, value: innerHeight });
      }
    });
  });

  describe('hover timing', () => {
    it('opens after the display delay, and closes the hide delay after the pointer left', () => {
      build();
      jest.useFakeTimers();

      hover(hot.getCell(0, 1));
      jest.advanceTimersByTime(249);

      expect(isVisible()).toBe(false);

      jest.advanceTimersByTime(1);

      expect(isVisible()).toBe(true);

      hover(hot.getCell(1, 0));
      jest.advanceTimersByTime(249);

      expect(isVisible()).toBe(true);

      jest.advanceTimersByTime(1);

      expect(isVisible()).toBe(false);
    });
  });

  describe('Escape', () => {
    it('closes a comment a hover opened, consumes the key, and keeps the cell closed while the pointer stays', () => {
      build();
      jest.useFakeTimers();
      hover(hot.getCell(0, 1));
      jest.advanceTimersByTime(250);

      const event = pressEscape();

      expect(isVisible()).toBe(false);
      expect(event.defaultPrevented).toBe(true);

      hover(hot.getCell(0, 1));
      jest.advanceTimersByTime(1000);

      expect(isVisible()).toBe(false);

      hover(hot.getCell(1, 0));
      hover(hot.getCell(0, 1));
      jest.advanceTimersByTime(250);

      expect(isVisible()).toBe(true);
    });

    it('keeps the cell closed while the selection stays on it, after the pointer left', () => {
      build();
      hot.selectCell(0, 1);
      jest.useFakeTimers();
      hover(hot.getCell(0, 1));
      jest.advanceTimersByTime(250);
      pressEscape();
      hover(hot.getCell(1, 0));
      hover(hot.getCell(0, 1));
      jest.advanceTimersByTime(1000);

      expect(isVisible()).toBe(false);

      hot.selectCell(1, 1);
      hover(hot.getCell(1, 0));
      hover(hot.getCell(0, 1));
      jest.advanceTimersByTime(250);

      expect(isVisible()).toBe(true);
    });

    it('leaves a comment the API opened', () => {
      build();
      hot.getPlugin('comments').showAtCell(0, 1);

      const event = pressEscape();

      expect(isVisible()).toBe(true);
      expect(event.defaultPrevented).toBe(false);
    });

    it('leaves the Escape of a focus outside the grid to it', () => {
      build();
      jest.useFakeTimers();

      const field = document.createElement('input');

      document.body.appendChild(field);
      field.focus();
      hover(hot.getCell(0, 1));
      jest.advanceTimersByTime(250);

      const event = pressEscape(field);

      expect(isVisible()).toBe(true);
      expect(event.defaultPrevented).toBe(false);

      field.remove();
    });

    it('keeps the Escape of a comment opened for editing: it closes the editing, and the cell stays closed while it holds the focus', () => {
      build();
      hot.selectCell(0, 1);

      const plugin = hot.getPlugin('comments');

      plugin.showAtCell(0, 1);
      plugin.focusEditor();
      hot.getShortcutManager().setActiveContextName('plugin:comments');
      pressEscape(plugin.getEditorInputElement());

      expect(isVisible()).toBe(false);

      focusCell(0, 1);

      expect(isVisible()).toBe(false);

      jest.useFakeTimers();
      hot.selectCell(1, 1);
      focusCell(1, 1);
      hover(hot.getCell(1, 0));
      hover(hot.getCell(0, 1));
      jest.advanceTimersByTime(250);

      expect(isVisible()).toBe(true);
    });
  });

  describe('focus', () => {
    it('shows the comment of a focused cell at once, read only', () => {
      build();
      jest.useFakeTimers();
      focusCell(0, 1);

      expect(isVisible()).toBe(true);
      expect(getPosition()).toEqual({ left: 150, top: 100 });
      expect(hot.getPlugin('comments').getEditorInputElement()).not.toBe(document.activeElement);
      expect(hot.getPlugin('comments').getEditorInputElement().readOnly).toBe(false);
      expect(document.activeElement).toBe(hot.getCell(0, 1));
    });

    it('opens when the grid focuses the highlighted cell of a selection', () => {
      build();
      hot.listen();
      hot.selectCell(0, 1);

      expect(document.activeElement).toBe(hot.getCell(0, 1));
      expect(isVisible()).toBe(true);
    });

    it('opens nothing for a focused cell without a comment', () => {
      build();
      focusCell(1, 1);

      expect(isVisible()).toBe(false);
    });

    it('hides when the focus moves to a cell without a comment, and moves to another commented cell', () => {
      build({
        cell: [
          { row: 0, col: 1, comment: { value: 'A note' } },
          { row: 1, col: 0, comment: { value: 'Another' } },
        ],
      });
      focusCell(0, 1);
      focusCell(1, 1);

      expect(isVisible()).toBe(false);

      focusCell(0, 1);
      focusCell(1, 0);

      expect(isVisible()).toBe(true);
      expect(hot.getPlugin('comments').range.from.row).toBe(1);
      expect(hot.getPlugin('comments').range.from.col).toBe(0);
    });

    it('hides when the focus leaves the grid, unless the pointer holds the cell', () => {
      build();
      jest.useFakeTimers();

      const field = document.createElement('input');

      document.body.appendChild(field);
      focusCell(0, 1);
      field.focus();

      expect(isVisible()).toBe(false);

      focusCell(0, 1);
      hover(hot.getCell(0, 1));
      field.focus();

      expect(isVisible()).toBe(true);

      field.remove();
    });

    it('moves to the focused cell when the pointer leaves the cell it opened', () => {
      build({
        cell: [
          { row: 0, col: 1, comment: { value: 'A note' } },
          { row: 1, col: 0, comment: { value: 'Another' } },
        ],
      });
      jest.useFakeTimers();
      focusCell(1, 0);
      hover(hot.getCell(0, 1));
      jest.advanceTimersByTime(250);

      expect(hot.getPlugin('comments').range.from.row).toBe(0);

      hover(hot.getCell(1, 1));
      jest.advanceTimersByTime(250);

      expect(isVisible()).toBe(true);
      expect(hot.getPlugin('comments').range.from.row).toBe(1);
      expect(hot.getPlugin('comments').range.from.col).toBe(0);
    });

    it('opens no comment for the other cells of a range selection: only the highlighted cell opens one', () => {
      build({
        cell: [
          { row: 0, col: 1, comment: { value: 'A note' } },
          { row: 1, col: 1, comment: { value: 'Another' } },
        ],
      });
      hot.listen();
      hot.selectCell(0, 1);
      hot.selection.setRangeEnd(hot._createCellCoords(1, 1));

      expect(document.activeElement).toBe(hot.getCell(0, 1));
      expect(isVisible()).toBe(true);
      expect(hot.getPlugin('comments').range.from.row).toBe(0);
    });

    it('closes on Escape, consumes the key, and keeps the cell closed until the focus and the pointer left', () => {
      build();
      jest.useFakeTimers();
      focusCell(0, 1);

      const event = pressEscape(hot.getCell(0, 1));

      expect(event.defaultPrevented).toBe(true);
      expect(isVisible()).toBe(false);

      focusCell(0, 1);

      expect(isVisible()).toBe(false);

      focusCell(1, 1);
      focusCell(0, 1);

      expect(isVisible()).toBe(true);
    });

    it('opens the comment for editing on Ctrl+Alt+M, with the field focused', async() => {
      build();
      hot.listen();
      hot.selectCell(0, 1);

      const plugin = hot.getPlugin('comments');
      const event = new KeyboardEvent('keydown', {
        key: 'm', code: 'KeyM', ctrlKey: true, altKey: true, bubbles: true, cancelable: true,
      });

      document.activeElement.dispatchEvent(event);
      await new Promise(resolve => queueMicrotask(resolve));

      expect(isVisible()).toBe(true);
      expect(document.activeElement).toBe(plugin.getEditorInputElement());
    });

    it('opens the cell editor, not the comment, on a printable key, and hides the comment', () => {
      build();
      hot.listen();
      hot.selectCell(0, 1);

      expect(isVisible()).toBe(true);

      hot.getActiveEditor().beginEditing();

      expect(hot.getActiveEditor().isOpened()).toBe(true);
      expect(isVisible()).toBe(false);
      expect(document.activeElement).not.toBe(hot.getPlugin('comments').getEditorInputElement());
    });

    it('leaves a comment the API opened when the focus moves', () => {
      build();
      hot.getPlugin('comments').showAtCell(0, 1);
      focusCell(1, 1);

      expect(isVisible()).toBe(true);
    });
  });
});
