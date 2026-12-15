import { RowScrollScale } from '../../../src/overlay/scroll/rowScrollScale';
import { changeRowRange, followViewportHeight, scrollRowsTo } from '../../../src/overlay/scroll/rowScroller';

const VIEWPORT = 400;

/**
 * A scroller the way the browser keeps one: it clamps its offset, and `moves` counts the changes a `scroll`
 * event would follow.
 *
 * @param {object} options The scroller.
 * @param {number} options.contentHeight The height of all the rows.
 * @param {number} [options.maxHeight=10000] The tallest the hider can be.
 * @param {number} [options.hiderOffset=0] The page content above the hider.
 * @param {number} [options.below=0] The page content below the hider.
 * @param {boolean} [options.smooth=false] Whether the offset is still the old one right after a write.
 * @returns {object}
 */
function createScroller({ contentHeight, maxHeight = 10000, hiderOffset = 0, below = 0, smooth = false }: {
  contentHeight: number, maxHeight?: number, hiderOffset?: number, below?: number, smooth?: boolean,
}) {
  const rowScrollScale = new RowScrollScale();
  let hiderHeight = Math.min(contentHeight, maxHeight);
  let viewportHeight = VIEWPORT;
  let offset = 0;
  let writes = 0;
  let moves = 0;
  const getLimit = () => hiderOffset + hiderHeight + below - viewportHeight;
  const element = {
    get scrollTop() {
      return offset;
    },
    set scrollTop(value: number) {
      writes += 1;

      const limited = Math.max(0, Math.min(value, getLimit()));

      if (limited !== offset && !smooth) {
        offset = limited;
        moves += 1;
      }
    },
  } as unknown as HTMLElement;

  rowScrollScale.setRange(contentHeight, maxHeight, VIEWPORT);

  const scroller = { element, rootWindow: window, rowScrollScale, hiderOffset };

  return {
    scroller,
    rowScrollScale,
    position: () => rowScrollScale.toRowOffset(offset - hiderOffset) + hiderOffset,
    writes: () => writes,
    moves: () => moves,
    /** Gives the viewport another height, and lets the grid learn about it before it draws. */
    resizeViewport(viewport: number) {
      viewportHeight = viewport;
      offset = Math.min(offset, getLimit());

      followViewportHeight(scroller, () => viewportHeight);
    },
    /** Gives the grid other rows, and the viewport another height when one is given. */
    change(height: number, viewport = viewportHeight) {
      // The browser pulls the offset back as soon as the viewport is taller, before the grid learns about it.
      viewportHeight = viewport;
      offset = Math.min(offset, getLimit());

      changeRowRange(scroller, {
        contentHeight: height,
        maxElementHeight: maxHeight,
        resizeHider: () => {
          hiderHeight = Math.min(height, maxHeight);
          offset = Math.min(offset, getLimit());
        },
        readViewportHeight: () => viewportHeight,
      });
    },
  };
}

describe('scrollRowsTo()', () => {
  it('should write the position as it is while the rows fit', () => {
    const { scroller } = createScroller({ contentHeight: 5000 });

    expect(scrollRowsTo(scroller, 1234.5)).toBe(true);
    expect(scroller.element.scrollTop).toBe(1234.5);
    expect(scrollRowsTo(scroller, 1234.5)).toBe(false);
  });

  it('should land on the exact row position past the limit', () => {
    const { scroller, position } = createScroller({ contentHeight: 300000 });

    [29600, 12345, 12346, 299600, 1, 0].forEach((target) => {
      expect(scrollRowsTo(scroller, target)).toBe(true);
      expect(position()).toBe(target);
    });
  });

  it('should move the offset for every new position, however close, so the browser fires an event', () => {
    const { scroller, moves, position } = createScroller({ contentHeight: 300000 });

    scrollRowsTo(scroller, 150000);

    for (let step = 1; step <= 5; step++) {
      scrollRowsTo(scroller, 150000 + step);

      expect(moves()).toBe(1 + step);
      expect(position()).toBe(150000 + step);
    }
  });

  it('should do nothing when the rows are there already', () => {
    const { scroller, writes } = createScroller({ contentHeight: 300000 });

    scrollRowsTo(scroller, 150000);

    expect(scrollRowsTo(scroller, 150000)).toBe(false);
    expect(writes()).toBe(1);
  });

  it('should count the content above the hider', () => {
    const { scroller, position } = createScroller({ contentHeight: 300000, hiderOffset: 60 });

    scrollRowsTo(scroller, 60 + 150000);

    expect(position()).toBe(60 + 150000);
  });

  it('should bend nothing while a smooth scroll is on its way', () => {
    const { scroller, rowScrollScale, position } = createScroller({ contentHeight: 300000, smooth: true });

    expect(scrollRowsTo(scroller, 150000)).toBe(false);
    expect(position()).toBe(0);
    // The offset the browser is heading for stands for the target, within what one pixel of it is worth.
    expect(Math.abs(rowScrollScale.toRowOffset(rowScrollScale.toScrollOffset(150000)) - 150000)).toBeLessThan(32);
  });
});

describe('followViewportHeight()', () => {
  it('should read the offset of a viewport that grew at the end as the end', () => {
    const { scroller, position, resizeViewport, writes } = createScroller({ contentHeight: 100000 });

    scrollRowsTo(scroller, 100000 - VIEWPORT);

    const writesBefore = writes();

    resizeViewport(900);

    expect(position()).toBe(100000 - 900);
    expect(writes()).toBe(writesBefore);
  });

  it('should keep the first row of a viewport that grew elsewhere', () => {
    const { scroller, position, resizeViewport } = createScroller({ contentHeight: 100000 });

    scrollRowsTo(scroller, 50000);
    resizeViewport(900);

    expect(position()).toBe(50000);
  });

  it('should not measure the viewport while the rows fit', () => {
    const { scroller } = createScroller({ contentHeight: 5000 });
    const readViewportHeight = jest.fn(() => 900);

    followViewportHeight(scroller, readViewportHeight);

    expect(readViewportHeight).not.toHaveBeenCalled();
  });
});

describe('changeRowRange()', () => {
  it('should keep the rows without touching the offset when the content grows a little', () => {
    const { scroller, position, writes, change } = createScroller({ contentHeight: 300000 });

    scrollRowsTo(scroller, 150000);
    change(309000);

    expect(position()).toBe(150000);
    expect(writes()).toBe(1);
  });

  it('should move the offset when keeping it would put rows out of reach', () => {
    const { scroller, position, change } = createScroller({ contentHeight: 300000 });

    scrollRowsTo(scroller, 299600);
    change(3000000);

    expect(position()).toBe(299600);
    expect(scroller.element.scrollTop).toBeLessThan(1100);
  });

  it('should not squeeze the rows added after a pinned position into what is left of the range', () => {
    const { scroller, rowScrollScale, position, change } = createScroller({ contentHeight: 300000 });

    scrollRowsTo(scroller, 299000);

    for (let height = 310000; height <= 600000; height += 10000) {
      change(height);

      expect(position()).toBe(299000);
    }

    const { scrollTop } = scroller.element;

    // The even mapping is about 62px of rows for each pixel here. A pin may double that at most.
    expect(rowScrollScale.toRowOffset(scrollTop + 10) - 299000).toBeLessThan(2 * 10 * (600000 / 9600));
  });

  it('should stop at the last row when the content shrank above the position', () => {
    const { scroller, position, change } = createScroller({ contentHeight: 300000 });

    scrollRowsTo(scroller, 250000);
    change(100000);

    expect(position()).toBe(100000 - VIEWPORT);
  });

  it('should stay at the last row when the viewport gets taller there', () => {
    const { scroller, position, change } = createScroller({ contentHeight: 300000 });

    scrollRowsTo(scroller, 300000 - VIEWPORT);
    change(300000, 900);

    expect(position()).toBe(300000 - 900);
  });

  it('should keep the first row of the viewport when it gets taller elsewhere', () => {
    const { scroller, position, change } = createScroller({ contentHeight: 300000 });

    scrollRowsTo(scroller, 150000);
    change(300000, 900);

    expect(position()).toBe(150000);
  });

  it('should leave the page alone while it shows what is below the grid', () => {
    const { scroller, writes, change } = createScroller({ contentHeight: 300000, hiderOffset: 60, below: 2000 });

    scroller.element.scrollTop = 11000;
    change(299900);
    change(400000);

    expect(scroller.element.scrollTop).toBe(11000);
    expect(writes()).toBe(1);
  });

  it('should keep the page below the grid when the hider gets shorter', () => {
    const { scroller, change } = createScroller({ contentHeight: 300000, hiderOffset: 60, below: 2000 });

    // 1340px past the bottom of the hider.
    scroller.element.scrollTop = 11400;
    change(8000);

    expect(scroller.element.scrollTop).toBe(60 + 8000 + 1340);
  });

  it('should go back to plain offsets when the content fits again', () => {
    const { scroller, change } = createScroller({ contentHeight: 300000 });

    scrollRowsTo(scroller, 5000);
    change(8000);

    expect(scroller.element.scrollTop).toBe(5000);
  });
});
