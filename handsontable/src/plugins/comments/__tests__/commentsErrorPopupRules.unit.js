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

    it('keeps the Escape of a comment opened for editing: it closes the editing and leaves the cell open to a hover', () => {
      build();
      hot.selectCell(0, 1);

      const plugin = hot.getPlugin('comments');

      plugin.showAtCell(0, 1);
      plugin.focusEditor();
      hot.getShortcutManager().setActiveContextName('plugin:comments');
      pressEscape(plugin.getEditorInputElement());

      expect(isVisible()).toBe(false);

      jest.useFakeTimers();
      hover(hot.getCell(1, 0));
      hover(hot.getCell(0, 1));
      jest.advanceTimersByTime(250);

      expect(isVisible()).toBe(true);
    });
  });
});
