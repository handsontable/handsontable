import Handsontable from '../../../index';
import { TEST_LICENSE_KEY } from '../../../../test/helpers/licenseKey';

const LICENSE_KEY = TEST_LICENSE_KEY;

/**
 * Moves the pointer onto an element the way a browser reports it to the Comments plugin.
 *
 * @param {HTMLElement} element The element under the pointer.
 */
function hover(element) {
  element.dispatchEvent(new MouseEvent('mouseover', { bubbles: true, clientX: 5, clientY: 5 }));
}

/**
 * Checks whether the comment editor is on screen.
 *
 * @returns {boolean}
 */
function isCommentShown() {
  const editor = document.querySelector('.htCommentsContainer .htComments');

  return !!editor && editor.style.display === 'block';
}

describe('Comments hover armed before the plugin is turned off', () => {
  let container;
  let hot;

  beforeAll(() => {
    Object.defineProperty(document, 'elementFromPoint', { configurable: true, value: () => null });
  });

  afterAll(() => {
    delete document.elementFromPoint;
  });

  beforeEach(() => {
    container = document.createElement('div');
    document.body.appendChild(container);
  });

  afterEach(() => {
    jest.useRealTimers();
    hot?.destroy();
    hot = null;
    container.remove();
  });

  it('does not open the comment editor once the plugin is off', () => {
    hot = new Handsontable(container, {
      data: [['a', 'b'], ['c', 'd']],
      comments: { displayDelay: 300 },
      cell: [{ row: 0, col: 0, comment: { value: 'Hello' } }],
      licenseKey: LICENSE_KEY,
    });
    const plugin = hot.getPlugin('comments');

    jest.useFakeTimers();
    hover(hot.getCell(0, 0));
    jest.advanceTimersByTime(50);

    hot.updateSettings({ comments: false });
    jest.advanceTimersByTime(600);

    expect(plugin.enabled).toBe(false);
    expect(isCommentShown()).toBe(false);
  });

  it('still opens the comment editor after the delay while the plugin stays on', () => {
    hot = new Handsontable(container, {
      data: [['a', 'b'], ['c', 'd']],
      comments: { displayDelay: 300 },
      cell: [{ row: 0, col: 0, comment: { value: 'Hello' } }],
      licenseKey: LICENSE_KEY,
    });

    jest.useFakeTimers();
    hover(hot.getCell(0, 0));
    jest.advanceTimersByTime(600);

    expect(isCommentShown()).toBe(true);
  });

  it('does not open the comment editor on a sheet with the plugin off reached during the delay', () => {
    hot = new Handsontable(container, {
      sheetsBar: {
        sheets: [
          {
            name: 'A',
            data: [['a', 'b'], ['c', 'd']],
            settings: { comments: { displayDelay: 300 }, cell: [{ row: 0, col: 0, comment: { value: 'Hello' } }] },
          },
          { name: 'B', data: [['x']], settings: { comments: false } },
        ],
      },
      licenseKey: LICENSE_KEY,
    });
    const plugin = hot.getPlugin('comments');

    jest.useFakeTimers();
    hover(hot.getCell(0, 0));
    jest.advanceTimersByTime(50);

    hot.getPlugin('sheetsBar').setActiveSheet('B');
    jest.advanceTimersByTime(600);

    expect(plugin.enabled).toBe(false);
    expect(isCommentShown()).toBe(false);
  });
});

describe('Comments hover armed before the grid\'s data changes', () => {
  let container;
  let hot;

  beforeAll(() => {
    Object.defineProperty(document, 'elementFromPoint', { configurable: true, value: () => null });
  });

  afterAll(() => {
    delete document.elementFromPoint;
  });

  beforeEach(() => {
    container = document.createElement('div');
    document.body.appendChild(container);
  });

  afterEach(() => {
    jest.useRealTimers();
    hot?.destroy();
    hot = null;
    container.remove();
  });

  /**
   * Builds a grid with a comment on cell (0, 0) shown 300 ms after the pointer rests on it.
   *
   * @param {Array} data The grid's data.
   * @returns {object} The Comments plugin.
   */
  function build(data) {
    hot = new Handsontable(container, {
      data,
      comments: { displayDelay: 300 },
      cell: [{ row: 0, col: 0, comment: { value: 'Hello' } }],
      licenseKey: LICENSE_KEY,
    });

    return hot.getPlugin('comments');
  }

  it('still shows the comment when a wrapper sends the same data again during the delay', () => {
    const data = [['a', 'b'], ['c', 'd']];

    build(data);

    jest.useFakeTimers();
    hover(hot.getCell(0, 0));
    jest.advanceTimersByTime(50);
    hot.updateSettings({ data });
    jest.advanceTimersByTime(600);

    expect(isCommentShown()).toBe(true);
  });

  it('still shows the comment when `updateData()` replaces the rows during the delay', () => {
    build([['a', 'b'], ['c', 'd']]);

    jest.useFakeTimers();
    hover(hot.getCell(0, 0));
    jest.advanceTimersByTime(50);
    hot.updateData([['e', 'f'], ['g', 'h']]);
    jest.advanceTimersByTime(600);

    expect(isCommentShown()).toBe(true);
  });

  it('still hides the open comment when a wrapper sends the same data again during the hide delay', () => {
    const data = [['a', 'b'], ['c', 'd']];
    const plugin = build(data);

    plugin.showAtCell(0, 0);

    expect(plugin.getEditorInputElement().closest('.htComments').style.display).toBe('block');

    jest.useFakeTimers();
    hover(hot.getCell(1, 1));
    jest.advanceTimersByTime(50);
    hot.updateSettings({ data });
    jest.advanceTimersByTime(600);

    expect(plugin.getEditorInputElement().closest('.htComments').style.display).not.toBe('block');
  });

  it('drops the show when `loadData()` leaves the hovered cell without a comment', () => {
    hot = new Handsontable(container, {
      data: [['a', 'b'], ['c', 'd']],
      comments: { displayDelay: 300 },
      licenseKey: LICENSE_KEY,
    });

    const plugin = hot.getPlugin('comments');

    plugin.setCommentAtCell(0, 0, 'Hello');

    jest.useFakeTimers();
    hover(hot.getCell(0, 0));
    jest.advanceTimersByTime(50);
    hot.loadData([['e', 'f'], ['g', 'h']]);
    jest.advanceTimersByTime(600);

    expect(plugin.getCommentAtCell(0, 0)).toBeUndefined();
    expect(isCommentShown()).toBe(false);
  });

  it('still shows the comment when `loadData()` keeps a comment on the hovered cell', () => {
    const data = [['a', 'b'], ['c', 'd']];

    hot = new Handsontable(container, {
      data,
      comments: { displayDelay: 300 },
      cells: (row, col) => (row === 0 && col === 0 ? { comment: { value: 'Hello' } } : {}),
      licenseKey: LICENSE_KEY,
    });

    jest.useFakeTimers();
    hover(hot.getCell(0, 0));
    jest.advanceTimersByTime(50);
    hot.loadData(data);
    jest.advanceTimersByTime(600);

    expect(isCommentShown()).toBe(true);
  });

  it('still hides the open comment when `loadData()` runs during the hide delay', () => {
    const plugin = build([['a', 'b'], ['c', 'd']]);

    plugin.showAtCell(0, 0);

    expect(plugin.getEditorInputElement().closest('.htComments').style.display).toBe('block');

    jest.useFakeTimers();
    hover(hot.getCell(1, 1));
    jest.advanceTimersByTime(50);
    hot.loadData([['e', 'f'], ['g', 'h']]);
    jest.advanceTimersByTime(600);

    expect(plugin.getEditorInputElement().closest('.htComments').style.display).not.toBe('block');
  });
});

