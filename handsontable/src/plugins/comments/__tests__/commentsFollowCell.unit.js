import Handsontable from '../../../index';
import { TEST_LICENSE_KEY } from '../../../../test/helpers/licenseKey';

describe('Comments: the shown editor follows its cell', () => {
  let scroller;
  let unrelated;
  let container;
  let hot;
  let plugin;
  let cellRect;
  let scrollerRect;
  let rectSpy;

  beforeEach(() => {
    // jsdom lays nothing out, so every box reads as zero, which reads as a cell outside the window. Each test
    // sets the box the cell reports, and the scroller can report a box of its own.
    cellRect = { top: 100, left: 100, width: 50, height: 23 };
    scrollerRect = null;
    rectSpy = jest.spyOn(Element.prototype, 'getBoundingClientRect').mockImplementation(function() {
      const box = this === scroller && scrollerRect ? scrollerRect : cellRect;

      return {
        ...box,
        right: box.left + box.width,
        bottom: box.top + box.height,
        x: box.left,
        y: box.top,
        toJSON() {},
      };
    });

    scroller = document.createElement('div');
    unrelated = document.createElement('div');
    container = document.createElement('div');
    scroller.appendChild(container);
    document.body.append(scroller, unrelated);

    hot = new Handsontable(container, {
      data: [['a', 'b'], ['c', 'd']],
      comments: true,
      cell: [{ row: 0, col: 1, comment: { value: 'A note' } }],
      licenseKey: TEST_LICENSE_KEY,
    });
    plugin = hot.getPlugin('comments');
  });

  afterEach(() => {
    hot?.destroy();
    hot = null;
    scroller.remove();
    unrelated.remove();
    rectSpy.mockRestore();
  });

  /**
   * Whether the comment editor is on screen.
   *
   * @returns {boolean}
   */
  function isEditorVisible() {
    return document.querySelector('.htComments').style.display === 'block';
  }

  /**
   * Opens the editor and counts the placements that follow it. A placement reads the cell's saved size.
   *
   * @returns {jest.SpyInstance}
   */
  function showAndCountPlacements() {
    plugin.showAtCell(0, 1);

    expect(isEditorVisible()).toBe(true);

    return jest.spyOn(plugin, 'getCommentMeta');
  }

  /**
   * Dispatches a `scroll` event on a target. `scroll` does not bubble, so the follower listens in the
   * capture phase on the document.
   *
   * @param {EventTarget} target The element or document that scrolled.
   */
  function scroll(target) {
    target.dispatchEvent(new Event('scroll'));
  }

  it('places the editor again when an element that contains the grid scrolls', () => {
    const placements = showAndCountPlacements();

    scroll(scroller);

    expect(placements).toHaveBeenCalled();
    expect(isEditorVisible()).toBe(true);
  });

  it('places the editor again on a window resize', () => {
    const placements = showAndCountPlacements();

    window.dispatchEvent(new Event('resize'));

    expect(placements).toHaveBeenCalled();
    expect(isEditorVisible()).toBe(true);
  });

  it('does nothing on a window scroll, which carries the page-absolute editor along', () => {
    const placements = showAndCountPlacements();

    scroll(document);

    expect(placements).not.toHaveBeenCalled();
    expect(isEditorVisible()).toBe(true);
  });

  it('does nothing when its own text scrolls', () => {
    const placements = showAndCountPlacements();

    scroll(document.querySelector('.htCommentTextArea'));

    expect(placements).not.toHaveBeenCalled();
    expect(isEditorVisible()).toBe(true);
  });

  it('does nothing when an element that does not contain the grid scrolls', () => {
    const placements = showAndCountPlacements();

    scroll(unrelated);

    expect(placements).not.toHaveBeenCalled();
    expect(isEditorVisible()).toBe(true);
  });

  it('keeps the editor shown, placed again, when an ancestor scroll takes its cell out of the window', () => {
    const placements = showAndCountPlacements();

    cellRect = { ...cellRect, top: -100 };

    scroll(scroller);

    expect(placements).toHaveBeenCalled();
    expect(isEditorVisible()).toBe(true);
  });

  it.each([
    ['above', { top: -100 }],
    ['below', { top: 10000 }],
    ['before the inline start', { left: -100 }],
    ['past the inline end', { left: 10000 }],
  ])('keeps the editor shown, placed again, when a resize leaves its cell %s the window', (_, offset) => {
    const placements = showAndCountPlacements();

    cellRect = { ...cellRect, ...offset };

    window.dispatchEvent(new Event('resize'));

    expect(placements).toHaveBeenCalled();
    expect(isEditorVisible()).toBe(true);
  });

  it('keeps the editor shown when the scrolled ancestor no longer shows its cell', () => {
    showAndCountPlacements();
    scrollerRect = { top: 300, left: 0, width: 400, height: 200 };

    scroll(scroller);

    expect(isEditorVisible()).toBe(true);
  });

  it('places a focused editor and keeps it shown when its cell leaves the window', () => {
    const placements = showAndCountPlacements();

    document.querySelector('.htCommentTextArea').focus();
    cellRect = { ...cellRect, top: -100 };

    window.dispatchEvent(new Event('resize'));

    expect(placements).toHaveBeenCalled();
    expect(isEditorVisible()).toBe(true);
  });

  it('places the editor again after the grid refreshed its size', () => {
    const placements = showAndCountPlacements();

    hot.runHooks('afterRefreshDimensions', {}, {}, false);

    expect(placements).toHaveBeenCalled();
    expect(isEditorVisible()).toBe(true);
  });

  it('hides, without throwing, when its anchor row is no longer rendered', () => {
    showAndCountPlacements();
    jest.spyOn(hot.view._wt, 'getCell').mockReturnValue(-2);

    expect(() => window.dispatchEvent(new Event('resize'))).not.toThrow();
    expect(isEditorVisible()).toBe(false);
  });

  it('follows nothing once hidden', () => {
    const placements = showAndCountPlacements();

    plugin.hide();
    scroll(scroller);
    window.dispatchEvent(new Event('resize'));

    expect(placements).not.toHaveBeenCalled();
  });

  it('stops listening when it hides', () => {
    const placements = showAndCountPlacements();

    plugin.hide();
    // Shown again behind the plugin's back: only a listener left behind would place it.
    document.querySelector('.htComments').style.display = 'block';
    scroll(scroller);
    window.dispatchEvent(new Event('resize'));

    expect(placements).not.toHaveBeenCalled();
  });

  it('keeps the editor shown, placed again, when the grid refreshed its size with the cell outside the window', () => {
    const placements = showAndCountPlacements();

    cellRect = { ...cellRect, top: -100 };
    hot.runHooks('afterRefreshDimensions', {}, {}, false);

    expect(placements).toHaveBeenCalled();
    expect(isEditorVisible()).toBe(true);
  });

  it('hides a focused editor whose anchor row is no longer rendered, where it was', () => {
    showAndCountPlacements();

    const editorElement = document.querySelector('.htComments');
    const { left, top } = editorElement.style;

    document.querySelector('.htCommentTextArea').focus();
    jest.spyOn(hot.view._wt, 'getCell').mockReturnValue(-2);
    window.dispatchEvent(new Event('resize'));

    expect(isEditorVisible()).toBe(false);
    expect([editorElement.style.left, editorElement.style.top]).toEqual([left, top]);
  });

  it('does not show the editor for a row the grid has not rendered', () => {
    jest.spyOn(hot.view._wt, 'getCell').mockReturnValue(-2);

    expect(plugin.showAtCell(0, 1)).toBe(false);
    expect(isEditorVisible()).toBe(false);

    const placements = jest.spyOn(plugin, 'getCommentMeta');

    scroll(scroller);

    expect(placements).not.toHaveBeenCalled();
  });

  it('hides an unfocused editor on the grid\'s own scroll', () => {
    showAndCountPlacements();

    hot.runHooks('afterScroll');

    expect(isEditorVisible()).toBe(false);
  });

  /**
   * Makes the grid report the rows and columns its viewport shows (jsdom lays nothing out).
   *
   * @param {number} lastRow The last row the viewport shows.
   * @param {number} lastColumn The last column the viewport shows.
   */
  function showInGridView(lastRow, lastColumn) {
    jest.spyOn(hot.view, 'getFirstPartiallyVisibleRow').mockReturnValue(0);
    jest.spyOn(hot.view, 'getLastPartiallyVisibleRow').mockReturnValue(lastRow);
    jest.spyOn(hot.view, 'getFirstPartiallyVisibleColumn').mockReturnValue(0);
    jest.spyOn(hot.view, 'getLastPartiallyVisibleColumn').mockReturnValue(lastColumn);
  }

  it('keeps a focused editor shown, placed again, on the grid\'s own scroll', () => {
    const placements = showAndCountPlacements();

    showInGridView(1, 1);
    document.querySelector('.htCommentTextArea').focus();
    hot.runHooks('afterScroll');

    expect(placements).toHaveBeenCalled();
    expect(isEditorVisible()).toBe(true);
  });

  it('hides a focused editor on the grid\'s own scroll once its cell left the grid\'s view', () => {
    showAndCountPlacements();

    showInGridView(1, 0);
    document.querySelector('.htCommentTextArea').focus();
    hot.runHooks('afterScroll');

    expect(isEditorVisible()).toBe(false);
  });
});

describe('Comments: the editor of a grid in a shadow root follows its cell', () => {
  let scroller;
  let host;
  let hot;
  let rectSpy;

  beforeEach(() => {
    rectSpy = jest.spyOn(Element.prototype, 'getBoundingClientRect').mockReturnValue({
      top: 100, left: 100, width: 50, height: 23, right: 150, bottom: 123, x: 100, y: 100, toJSON() {},
    });
    scroller = document.createElement('div');
    host = document.createElement('div');
    scroller.appendChild(host);
    document.body.appendChild(scroller);

    const container = document.createElement('div');

    host.attachShadow({ mode: 'open' }).appendChild(container);
    hot = new Handsontable(container, {
      data: [['a', 'b'], ['c', 'd']],
      comments: true,
      cell: [{ row: 0, col: 1, comment: { value: 'A note' } }],
      licenseKey: TEST_LICENSE_KEY,
    });
  });

  afterEach(() => {
    hot?.destroy();
    hot = null;
    scroller.remove();
    rectSpy.mockRestore();
  });

  it('places the editor again when a scroller around the shadow host scrolls', () => {
    const plugin = hot.getPlugin('comments');

    plugin.showAtCell(0, 1);

    const placements = jest.spyOn(plugin, 'getCommentMeta');

    scroller.dispatchEvent(new Event('scroll'));

    expect(placements).toHaveBeenCalled();
  });
});
