import EventManager from '../../../../eventManager';
import { createWindowing } from '../windowing';
import type { WindowingOptions } from '../types';

/**
 * Builds a windowing over a scroller of a given height, with rows of 20px.
 *
 * @param {object} [setup] The list.
 * @param {number} [setup.count] The number of rows.
 * @param {number} [setup.viewport] The scroller's client height.
 * @param {object} [options] More windowing options.
 * @returns {object} The windowing, its scroller, and its parts.
 */
function windowingOf({ count = 100, viewport = 100 } = {}, options: Partial<WindowingOptions> = {}) {
  const state = { count, rowHeight: 20 };
  const scroller = document.createElement('div');
  const eventManager = new EventManager({});
  const onRangeChange = jest.fn();

  Object.defineProperty(scroller, 'clientHeight', { value: viewport });

  const windowing = createWindowing({
    eventManager,
    scroller,
    getCount: () => state.count,
    getRowHeight: () => state.rowHeight,
    overscan: 2,
    onRangeChange,
    ...options,
  });
  const scrollTo = (top: number) => {
    scroller.scrollTop = top;
    scroller.dispatchEvent(new Event('scroll'));
  };

  return { windowing, scroller, state, eventManager, onRangeChange, scrollTo };
}

describe('createWindowing', () => {
  it('starts with the rows at the top plus the overscan, without a call', () => {
    const { windowing, onRangeChange } = windowingOf();

    // 100px of 20px rows shows rows 0 to 4.
    expect(windowing.getRange()).toEqual({ first: 0, last: 6 });
    expect(onRangeChange).not.toHaveBeenCalled();
  });

  it('follows the scroll and reports a changed range once', () => {
    const { windowing, onRangeChange, scrollTo } = windowingOf();

    scrollTo(400);

    // Rows 20 to 24 are visible.
    expect(windowing.getRange()).toEqual({ first: 18, last: 26 });
    expect(onRangeChange).toHaveBeenCalledTimes(1);
    expect(onRangeChange).toHaveBeenCalledWith({ first: 18, last: 26 });

    scrollTo(405);

    // Row 25 is partly visible now.
    expect(windowing.getRange()).toEqual({ first: 18, last: 27 });

    scrollTo(406);

    expect(onRangeChange).toHaveBeenCalledTimes(2);
  });

  it('stops at the last row', () => {
    const { windowing, scrollTo } = windowingOf();

    scrollTo(1900);

    expect(windowing.getRange()).toEqual({ first: 93, last: 99 });
  });

  it('draws the rows the viewport is going to show when the scroll position is past the list\'s end', () => {
    const { windowing, state, scroller } = windowingOf();

    // The list got shorter while it was scrolled deep. The browser is going to clamp the scroll
    // position to 100px (200px of rows in a 100px viewport), which shows rows 5 to 9.
    scroller.scrollTop = 1900;
    state.count = 10;
    windowing.refresh();

    expect(windowing.getRange()).toEqual({ first: 3, last: 9 });
  });

  it('draws from the top when a list scrolled deep gets shorter than its viewport', () => {
    const { windowing, state, scroller } = windowingOf();

    scroller.scrollTop = 1900;
    state.count = 3;
    windowing.refresh();

    expect(windowing.getRange()).toEqual({ first: 0, last: 2 });
  });

  it('uses an overscan of 5 by default', () => {
    const { windowing } = windowingOf({}, { overscan: undefined });

    expect(windowing.getRange()).toEqual({ first: 0, last: 9 });
  });

  it('takes the viewport height from the owner when it gives one', () => {
    // The scroller is not shown yet and measures 0; the owner knows it is going to be 200px tall.
    const { windowing } = windowingOf({ viewport: 0 }, { getViewportHeight: () => 200 });

    expect(windowing.getRange()).toEqual({ first: 0, last: 11 });

    windowing.reveal(30);

    expect(windowing.getRange()).toEqual({ first: 19, last: 32 });
  });

  it('has an empty range for an empty list', () => {
    const { windowing } = windowingOf({ count: 0 });

    expect(windowing.getRange()).toEqual({ first: 0, last: -1 });
  });

  it.each([0, -1, NaN])('covers every row when the row height is %p', (rowHeight) => {
    const { windowing, state } = windowingOf({ count: 30 });

    state.rowHeight = rowHeight;
    windowing.refresh();

    expect(windowing.getRange()).toEqual({ first: 0, last: 29 });
  });

  describe('reveal', () => {
    it('scrolls down just enough and draws the row before it returns', () => {
      const { windowing, scroller, onRangeChange } = windowingOf();

      windowing.reveal(30);

      // Row 30 ends at 620px; a 100px viewport then starts at 520px.
      expect(scroller.scrollTop).toBe(520);
      expect(windowing.getRange()).toEqual({ first: 24, last: 32 });
      expect(onRangeChange).toHaveBeenCalledTimes(1);
    });

    it('scrolls up to the top of the row', () => {
      const { windowing, scroller, scrollTo } = windowingOf();

      scrollTo(1000);
      windowing.reveal(10);

      expect(scroller.scrollTop).toBe(200);
      expect(windowing.getRange()).toEqual({ first: 8, last: 16 });
    });

    it('does not scroll for a row that is fully visible', () => {
      const { windowing, scroller, onRangeChange, scrollTo } = windowingOf();

      scrollTo(400);
      onRangeChange.mockClear();
      windowing.reveal(22);

      expect(scroller.scrollTop).toBe(400);
      expect(onRangeChange).not.toHaveBeenCalled();
    });

    it.each([-1, 100])('ignores the index %p outside the list', (index) => {
      const { windowing, scroller, onRangeChange } = windowingOf();

      windowing.reveal(index);

      expect(scroller.scrollTop).toBe(0);
      expect(onRangeChange).not.toHaveBeenCalled();
    });
  });

  it('recomputes on refresh after the row count changed', () => {
    const { windowing, state, onRangeChange } = windowingOf({ count: 3 });

    expect(windowing.getRange()).toEqual({ first: 0, last: 2 });

    state.count = 50;
    windowing.refresh();

    expect(windowing.getRange()).toEqual({ first: 0, last: 6 });
    expect(onRangeChange).toHaveBeenCalledTimes(1);
  });

  it('removes its scroll listener on destroy', () => {
    const { windowing, eventManager, scroller, onRangeChange, scrollTo } = windowingOf();
    const listeners = () => (eventManager.context?.eventListeners ?? []).filter(entry => entry.element === scroller);

    expect(listeners().length).toBe(1);

    windowing.destroy();
    scrollTo(400);

    expect(listeners().length).toBe(0);
    expect(onRangeChange).not.toHaveBeenCalled();
  });
});
