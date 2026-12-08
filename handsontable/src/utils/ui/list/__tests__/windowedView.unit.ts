import { createTestContext, countListeners } from '../../__tests__/testContext';
import { createWindowedView } from '../windowedView';
import type { ListItem, WindowedViewOptions } from '../types';

interface Row extends ListItem {
  label: string;
}

const ROW_HEIGHT = 20;

/**
 * Builds `count` rows with stable keys.
 *
 * @param {number} count The number of rows.
 * @returns {Row[]}
 */
function rowsOf(count: number): Row[] {
  return Array.from({ length: count }, (unused, index) => ({ key: `k${index}`, label: `Row ${index}` }));
}

/**
 * Makes jsdom report a layout: every item is `ROW_HEIGHT` tall and the list shows `viewport` pixels.
 *
 * @param {number} viewport The height of the visible part of the list.
 */
function layOut(viewport: number) {
  jest.spyOn(HTMLLIElement.prototype, 'getBoundingClientRect')
    .mockReturnValue({ height: ROW_HEIGHT } as DOMRect);
  jest.spyOn(HTMLElement.prototype, 'offsetHeight', 'get').mockReturnValue(ROW_HEIGHT);
  jest.spyOn(HTMLUListElement.prototype, 'clientHeight', 'get').mockReturnValue(viewport);
}

/**
 * Builds a windowed view over a list the test can replace.
 *
 * @param {Row[]} initial The rows.
 * @param {object} [options] View options to replace.
 * @returns {object} The view, and what the test changes and asserts on.
 */
function viewOf(initial: Row[], options: Partial<WindowedViewOptions<Row>> = {}) {
  const context = createTestContext();
  const state = { rows: initial, pinned: -1 };
  const afterDraw = jest.fn((li: HTMLLIElement, index: number) => {
    li.dataset.index = String(index);
  });
  const view = createWindowedView<Row>({
    ...context,
    getItems: () => state.rows,
    getPinned: () => state.pinned,
    windowAbove: 5,
    renderItem: (li, row) => {
      li.textContent = row.label;
    },
    afterDraw,
    ...options,
  });

  document.body.appendChild(view.element);

  const drawn = () => Array.from(view.element.children).map(li => (li as HTMLElement).dataset.index);
  const scrollTo = (top: number) => {
    view.element.scrollTop = top;
    view.element.dispatchEvent(new Event('scroll'));
  };

  return { view, state, afterDraw, drawn, scrollTo, eventManager: context.eventManager };
}

afterEach(() => {
  jest.restoreAllMocks();
  document.body.replaceChildren();
});

describe('createWindowedView', () => {
  it('draws every item of a list no longer than `windowAbove`, with no space written', async() => {
    layOut(100);

    const { view, drawn } = viewOf(rowsOf(5));

    view.render();

    expect(drawn()).toEqual(['0', '1', '2', '3', '4']);
    expect(Array.from(view.element.children).every(li => (li as HTMLElement).style.cssText === '')).toBe(true);
    expect(view.element.querySelector('[aria-setsize]')).toBe(null);
  });

  it('draws every item when `windowAbove` is left out', async() => {
    layOut(100);

    const { view, drawn } = viewOf(rowsOf(40), { windowAbove: undefined });

    view.render();

    expect(drawn().length).toBe(40);
  });

  it('draws the visible rows plus the overscan, and keeps the scroll height in margins', async() => {
    layOut(100);

    const { view, drawn } = viewOf(rowsOf(100));

    view.render();

    const items = Array.from(view.element.children) as HTMLElement[];

    // 5 visible rows and 5 rows of overscan below.
    expect(drawn()).toEqual(['0', '1', '2', '3', '4', '5', '6', '7', '8', '9']);
    expect(items[0].style.marginTop).toBe('');
    expect(items[9].style.marginBottom).toBe(`${90 * ROW_HEIGHT}px`);
    expect(view.getRowHeight()).toBe(ROW_HEIGHT);
  });

  it('follows the scroll: the rows before the range become the first item\'s margin', async() => {
    layOut(100);

    const { view, drawn, scrollTo } = viewOf(rowsOf(100));

    view.render();
    scrollTo(1000);

    const items = Array.from(view.element.children) as HTMLElement[];

    expect(drawn()[0]).toBe('45');
    expect(drawn()[drawn().length - 1]).toBe('59');
    expect(items[0].style.marginTop).toBe(`${45 * ROW_HEIGHT}px`);
    expect(items[items.length - 1].style.marginBottom).toBe(`${40 * ROW_HEIGHT}px`);
  });

  it('reports the whole list to assistive technology while it is windowed', async() => {
    layOut(100);

    const { view, scrollTo } = viewOf(rowsOf(100));

    view.render();
    scrollTo(1000);

    const first = view.element.children[0];

    expect(first.getAttribute('aria-setsize')).toBe('100');
    expect(first.getAttribute('aria-posinset')).toBe('46');
  });

  it('returns no element for an index before the list, with and without a pinned item', async() => {
    layOut(100);

    const { view, state } = viewOf(rowsOf(100));

    view.render();

    expect(view.getItemElement(-1)).toBe(null);

    state.pinned = 2;
    view.redraw();

    expect(view.getItemElement(-1)).toBe(null);
  });

  it('keeps the pinned item drawn before the range, with the rows between as margin', async() => {
    layOut(100);

    const { view, state, drawn, scrollTo } = viewOf(rowsOf(100));

    state.pinned = 2;
    view.render();
    scrollTo(1000);

    const items = Array.from(view.element.children) as HTMLElement[];

    expect(drawn()[0]).toBe('2');
    expect(drawn()[1]).toBe('45');
    expect(items[0].style.marginTop).toBe(`${2 * ROW_HEIGHT}px`);
    expect(items[1].style.marginTop).toBe(`${42 * ROW_HEIGHT}px`);
    expect(view.getItemElement(2)).toBe(items[0]);
    expect(view.getIndexOf(items[1])).toBe(45);
  });

  it('keeps the pinned item drawn after the range, and the scroll height with it', async() => {
    layOut(100);

    const { view, state, drawn } = viewOf(rowsOf(100));

    state.pinned = 80;
    view.render();

    const items = Array.from(view.element.children) as HTMLElement[];
    const last = items[items.length - 1];

    expect(drawn()[drawn().length - 1]).toBe('80');
    expect(last.style.marginTop).toBe(`${70 * ROW_HEIGHT}px`);
    expect(last.style.marginBottom).toBe(`${19 * ROW_HEIGHT}px`);
  });

  it('draws the new pinned item on `redraw()` without reading the items again', async() => {
    layOut(100);

    const getItems = jest.fn(() => rowsOf(100));
    const { view, state, drawn } = viewOf([], { getItems });

    view.render();
    getItems.mockClear();
    state.pinned = 50;
    view.redraw();

    expect(drawn()).toContain('50');
    expect(getItems).not.toHaveBeenCalled();
  });

  it('reveals an item outside the range: it scrolls and draws it before it returns', async() => {
    layOut(100);

    const { view } = viewOf(rowsOf(100));

    view.render();
    view.reveal(70);

    expect(view.element.scrollTop).toBe((71 * ROW_HEIGHT) - 100);
    expect(view.getItemElement(70)).not.toBe(null);
  });

  it('draws only its first rows while hidden, and windows once it is rendered shown', async() => {
    const { view, drawn } = viewOf(rowsOf(100));

    // jsdom measures 0 for everything: the list is as good as hidden.
    view.render();

    expect(drawn().length).toBe(10);
    expect(view.getRowHeight()).toBe(0);
    expect((view.element.lastElementChild as HTMLElement).style.marginBottom).toBe('');

    layOut(100);
    view.render();

    expect(view.getRowHeight()).toBe(ROW_HEIGHT);
    expect((view.element.lastElementChild as HTMLElement).style.marginBottom).toBe(`${90 * ROW_HEIGHT}px`);
  });

  it('measures a list that was rendered hidden on the first `reveal()`', async() => {
    const { view } = viewOf(rowsOf(100));

    view.render();
    layOut(100);
    view.reveal(70);

    expect(view.getItemElement(70)).not.toBe(null);
  });

  it('takes the hidden viewport height from the owner while the list measures 0', async() => {
    jest.spyOn(HTMLLIElement.prototype, 'getBoundingClientRect').mockReturnValue({ height: ROW_HEIGHT } as DOMRect);
    jest.spyOn(HTMLElement.prototype, 'offsetHeight', 'get').mockReturnValue(ROW_HEIGHT);

    const { view, drawn } = viewOf(rowsOf(100), { getHiddenViewportHeight: () => 200 });

    view.render();

    // 10 rows in 200px, plus 5 of overscan.
    expect(drawn().length).toBe(15);
  });

  it('reports the row height once, and again only when it changes', async() => {
    layOut(100);

    const onRowHeight = jest.fn();
    const { view } = viewOf(rowsOf(100), { onRowHeight });

    view.render();
    view.render();

    expect(onRowHeight.mock.calls).toEqual([[ROW_HEIGHT]]);
  });

  it('draws the shorter list after the items change, ignoring a late scroll event', async() => {
    layOut(100);

    const { view, state, drawn, scrollTo } = viewOf(rowsOf(100));

    view.render();
    scrollTo(1000);
    state.rows = rowsOf(3);
    view.render();
    // The browser clamps the scroll position of the short list and reports it.
    scrollTo(0);

    expect(drawn()).toEqual(['0', '1', '2']);
  });

  it('passes a click on to `onActivate` with the index in the whole list', async() => {
    layOut(100);

    const onActivate = jest.fn();
    const { view, scrollTo } = viewOf(rowsOf(100), { onActivate });

    view.render();
    scrollTo(1000);
    (view.element.children[1] as HTMLElement).click();

    expect(onActivate.mock.calls[0][0]).toBe(46);
  });

  it('removes its listeners and its element on destroy', async() => {
    const { view, eventManager } = viewOf(rowsOf(3));
    const { element } = view;

    view.render();
    view.destroy();

    expect(countListeners(eventManager, element)).toBe(0);
    expect(element.isConnected).toBe(false);
  });
});
