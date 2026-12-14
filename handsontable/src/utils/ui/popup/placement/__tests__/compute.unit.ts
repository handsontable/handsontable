import { computeMenuPosition, computeMenuSidePosition, type MenuPlacementInput } from '../compute';

/**
 * A 200 by 100px menu placed against the point (300.9, 150.9) with a 40 by 20px anchor, in a
 * window scrolled by (1000, 500). Each case changes what it measures.
 *
 * @param {object} [overrides] Fields to replace.
 * @returns {MenuPlacementInput}
 */
function inputOf(overrides: Partial<MenuPlacementInput> = {}): MenuPlacementInput {
  return {
    mode: 'fit',
    cursor: { top: 150.9, left: 300.9, width: 40, height: 20 },
    offsets: { above: -7, below: 3, left: 11, right: 5 },
    popup: { width: 200, height: 100, scrollHeight: 98 },
    viewport: { innerWidth: 1280, innerHeight: 720, clientWidth: 1280, clientHeight: 720 },
    scroll: { x: 1000, y: 500 },
    containerDirection: 'ltr',
    documentDirection: 'ltr',
    parentInsets: null,
    ...overrides,
  };
}

describe('computeMenuSidePosition', () => {
  it('places a menu on each side of its point, in page coordinates, with the offset of that side', () => {
    // The point is truncated to (300, 150), which is (1300, 650) in the page.
    expect(computeMenuSidePosition(inputOf(), 'below')).toBe(650 + 3 + 1);
    expect(computeMenuSidePosition(inputOf(), 'above')).toBe(650 - 7 - 100);
    expect(computeMenuSidePosition(inputOf(), 'right')).toBe(1300 + 5);
    expect(computeMenuSidePosition(inputOf(), 'left')).toBe(1300 + 11 - 200);
  });

  it('places a submenu by its parent row and the parent menu\'s insets, without the offsets', () => {
    const input = inputOf({ parentInsets: { paddingTop: 4, borderTop: 1, borderLeft: 2, borderRight: 3 } });

    expect(computeMenuSidePosition(input, 'below')).toBe(650 - 4 - 1);
    // Lined up with the bottom of the parent row, by the submenu's scroll height.
    expect(computeMenuSidePosition(input, 'above')).toBe(650 + 20 - 98 + 4 + 1);
    expect(computeMenuSidePosition(input, 'right')).toBe(1300 + 40 + 3);
    // The one side that keeps an offset: `left` is added before the parent's border is taken off.
    expect(computeMenuSidePosition(input, 'left')).toBe(1300 + 11 - 200 - 2);
  });

  it('does not test the fit and does not clamp', () => {
    const input = inputOf({ cursor: { top: 5, left: 5 }, popup: { width: 4000, height: 3000 } });

    expect(computeMenuSidePosition(input, 'above')).toBe(505 - 7 - 3000);
    expect(computeMenuSidePosition(input, 'left')).toBe(1005 + 11 - 4000);
  });

  it('reads an event\'s page coordinates as they are', () => {
    const input = inputOf({ cursor: { top: 650.9, left: 1300.9, coordinates: 'page' } });

    expect(computeMenuSidePosition(input, 'below')).toBe(650 + 3 + 1);
    expect(computeMenuSidePosition(input, 'right')).toBe(1300 + 5);
  });
});

describe('a reserved gutter at the viewport\'s left edge', () => {
  // A 15px gutter on both edges: the box starts at 15 and is 1250px wide, and page x = 0 is 15px from the
  // viewport's left edge when the window is not scrolled.
  const gutter = {
    viewport: {
      innerWidth: 1280, innerHeight: 720, clientWidth: 1280, clientHeight: 720, boxLeft: 15, boxWidth: 1250,
    },
    scroll: { x: 0, y: 0 },
  };

  it('turns a viewport point into a page coordinate by the box\'s origin, not by the scroll offset', () => {
    // The point (300, 150) is 285px from the page's left edge.
    expect(computeMenuSidePosition(inputOf(gutter), 'right')).toBe(285 + 5);
    expect(computeMenuSidePosition(inputOf(gutter), 'left')).toBe(285 + 11 - 200);
  });

  it('keeps a menu wider than the box at the box\'s left edge, which is page x 0 here', () => {
    const input = inputOf({
      ...gutter,
      cursor: { top: 100, left: 600, width: 0, height: 0 },
      popup: { width: 4000, height: 100 },
    });

    expect(computeMenuPosition(input).left).toBe(0);
  });

  it('picks the inline side from the room in the box', () => {
    // An RTL menu 200px wide needs 200px between the box's left edge and the point.
    const room = (left: number) => computeMenuPosition(inputOf({
      ...gutter, cursor: { top: 100, left, width: 0, height: 0 }, containerDirection: 'rtl',
    })).left;

    // Point at 214: 199px of room, so it opens on the right of the point (214 - 15 + 5).
    expect(room(214)).toBe(204);
    // Point at 215: 200px of room, so it opens on the left (215 - 15 + 11 - 200).
    expect(room(215)).toBe(11);
  });

  it('clamps the right edge to the box\'s width', () => {
    // The point is 985px into the page; the right offset puts the menu at 1085, so it would end at 1285.
    const input = inputOf({
      ...gutter,
      cursor: { top: 100, left: 1000, width: 0, height: 0 },
      offsets: { above: 0, below: 0, left: 0, right: 100 },
    });

    // The box ends at page x 1250: the menu ends there, not at the 1280 the client width says.
    expect(computeMenuPosition(input).left).toBe(1250 - 200);
  });
});
