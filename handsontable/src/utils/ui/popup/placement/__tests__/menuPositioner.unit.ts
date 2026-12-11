import { Positioner } from '../../../../menu/menu/positioner';
import { computeMenuPosition, type MenuPlacementInput, type MenuPlacementMode } from '../compute';
import type { ParentMenuInsets, PlacementDirection, PlacementOffsets } from '../types';

/**
 * Runs the menu library's `Positioner` and `computeMenuPosition()` on the same inputs and expects
 * the same `top` and `left`, over a grid of inputs that reaches every branch: the three constructor
 * modes, both container and document directions, a point given as a literal and as an event,
 * offsets, a parent menu's insets, a scrolled window, a horizontal scrollbar, and menus that fit,
 * fit on one side only, and are larger than the viewport.
 *
 * The `Positioner` is an adapter over the engine: it reads the DOM, calls `computeMenuPosition()`,
 * and writes the result. This test is what pins that reading: the mode its two flags name, the
 * cursor of a literal and of an event, the four offsets, the insets it parses from the parent menu,
 * the container's sizes and direction, the document's direction, the window's scroll and sizes. A
 * value it reads from the wrong place, or does not pass on, gives a different pixel here.
 *
 * Before the `Positioner` was moved onto the engine it held its own arithmetic, and this same test
 * compared the two implementations: that is how the port was proven. The arithmetic itself is now
 * pinned by `menuReplay.unit.ts`, `compute.unit.ts`, and the menu library's `positioner.unit.ts`.
 * jsdom lays nothing out, so every size is declared.
 */

const VIEWPORT_WIDTH = 320;
const VIEWPORT_HEIGHT = 390;
// A vertical scrollbar: `innerWidth` counts it, `clientWidth` does not. The positioner fits and
// clamps against `clientWidth`, so an engine that read `innerWidth` gives other pixels.
const VERTICAL_SCROLLBAR = 17;
const INSETS: ParentMenuInsets = { paddingTop: 4, borderTop: 1, borderLeft: 2, borderRight: 3 };
const ANCHOR = { width: 40, height: 20 };
const NO_OFFSETS: PlacementOffsets = { above: 0, below: 0, left: 0, right: 0 };
const SOME_OFFSETS: PlacementOffsets = { above: -20, below: 3, left: 30, right: 5 };

const MODES: [MenuPlacementMode, boolean, boolean][] = [
  ['fit', true, false],
  ['below', false, true],
  ['free', false, false],
];

interface Case {
  mode: MenuPlacementMode;
  keepInViewport: boolean;
  keepVertically: boolean;
  containerDirection: PlacementDirection;
  documentDirection: PlacementDirection;
  width: number;
  height: number;
  top: number;
  left: number;
  anchor: { width: number; height: number };
  scroll: { x: number; y: number };
  offsets: PlacementOffsets;
  parentInsets: ParentMenuInsets | null;
  scrollbar: number;
  asEvent: boolean;
}

/**
 * Declares a read-only layout property on an object.
 *
 * @param {object} target The object.
 * @param {string} name The property.
 * @param {number} value Its value.
 */
function declare(target: object, name: string, value: number) {
  Object.defineProperty(target, name, { value, configurable: true, writable: true });
}

/**
 * A box as `getBoundingClientRect()` returns it. jsdom has no `DOMRect`.
 *
 * @param {number} left The left edge in viewport coordinates.
 * @param {number} top The top edge in viewport coordinates.
 * @param {number} width The width.
 * @param {number} height The height.
 * @returns {DOMRect}
 */
function viewportBox(left: number, top: number, width: number, height: number): DOMRect {
  return {
    left, top, width, height, x: left, y: top, right: left + width, bottom: top + height, toJSON: () => ({}),
  };
}

/**
 * Builds a parent menu container with the two elements the positioner reads the insets from.
 *
 * @returns {HTMLElement}
 */
function createParentMenu(): HTMLElement {
  const parent = document.createElement('div');
  const master = document.createElement('div');
  const holder = document.createElement('div');
  const core = document.createElement('table');

  master.className = 'ht_master';
  master.style.paddingTop = `${INSETS.paddingTop}px`;
  master.style.borderTop = `${INSETS.borderTop}px solid`;
  holder.className = 'wtHolder';
  core.className = 'htCore';
  core.style.borderLeftWidth = `${INSETS.borderLeft}px`;
  core.style.borderRightWidth = `${INSETS.borderRight}px`;
  // The main table, where a menu grid keeps it: the top clones stand before `.ht_master` in the DOM, so the
  // positioner reads the inline borders from `.ht_master > .wtHolder .htCore`, not from the first `.htCore`.
  holder.appendChild(core);
  master.appendChild(holder);
  parent.appendChild(master);
  document.body.appendChild(parent);

  return parent;
}

/**
 * Places a menu with the `Positioner`, as the menu library does today.
 *
 * @param {Case} c The case.
 * @param {HTMLElement} parentMenu The parent menu of a submenu.
 * @returns {{ top: number, left: number }} The `top` and `left` it wrote.
 */
function placeWithPositioner(c: Case, parentMenu: HTMLElement) {
  const container = document.createElement('div');
  const positioner = new Positioner(c.keepInViewport, c.keepVertically);

  document.body.appendChild(container);
  container.getBoundingClientRect = () => viewportBox(
    Number.parseFloat(container.style.left) - window.scrollX,
    Number.parseFloat(container.style.top) - window.scrollY,
    c.width,
    c.height,
  );
  container.dir = c.containerDirection;
  document.documentElement.style.direction = c.documentDirection;
  declare(container, 'offsetWidth', c.width);
  declare(container, 'offsetHeight', c.height);
  // A container with a 1px border: its scroll height is 2px less than its offset height.
  declare(container, 'scrollHeight', c.height - 2);
  declare(window, 'scrollX', c.scroll.x);
  declare(window, 'scrollY', c.scroll.y);
  declare(window, 'innerHeight', VIEWPORT_HEIGHT);
  declare(window, 'innerWidth', VIEWPORT_WIDTH + VERTICAL_SCROLLBAR);
  declare(document.documentElement, 'clientWidth', VIEWPORT_WIDTH);
  declare(document.documentElement, 'clientHeight', VIEWPORT_HEIGHT - c.scrollbar);

  positioner.setElement(container);
  Object.entries(c.offsets).forEach(([direction, offset]) => positioner.setOffset(direction, offset));

  if (c.parentInsets) {
    positioner.setParentElement(parentMenu);
  }

  if (c.asEvent) {
    const target = document.createElement('div');
    const event = new MouseEvent('contextmenu');

    declare(target, 'clientWidth', c.anchor.width);
    declare(target, 'clientHeight', c.anchor.height);
    declare(event, 'clientX', c.left);
    declare(event, 'clientY', c.top);
    Object.defineProperty(event, 'target', { value: target });
    positioner.updatePosition(event);
  } else {
    positioner.updatePosition({ top: c.top, left: c.left, ...c.anchor });
  }

  const written = { top: Number.parseFloat(container.style.top), left: Number.parseFloat(container.style.left) };

  container.remove();

  return written;
}

/**
 * Turns a case into the engine's input, as an owner would hand it over.
 *
 * @param {Case} c The case.
 * @returns {MenuPlacementInput}
 */
function toInput(c: Case): MenuPlacementInput {
  return {
    mode: c.mode,
    cursor: { top: c.top, left: c.left, ...c.anchor },
    offsets: c.offsets,
    popup: { width: c.width, height: c.height, scrollHeight: c.height - 2 },
    viewport: {
      innerWidth: VIEWPORT_WIDTH + VERTICAL_SCROLLBAR,
      innerHeight: VIEWPORT_HEIGHT,
      clientWidth: VIEWPORT_WIDTH,
      clientHeight: VIEWPORT_HEIGHT - c.scrollbar,
    },
    scroll: c.scroll,
    containerDirection: c.containerDirection,
    documentDirection: c.documentDirection,
    parentInsets: c.parentInsets,
  };
}

/**
 * Builds every combination of the values a case is made of.
 *
 * @returns {Case[]}
 */
function buildCases(): Case[] {
  const cases: Case[] = [];
  const directions: PlacementDirection[] = ['ltr', 'rtl'];
  const surfaces: [PlacementOffsets, ParentMenuInsets | null][] = [
    [NO_OFFSETS, null], [SOME_OFFSETS, null], [NO_OFFSETS, INSETS],
  ];

  MODES.forEach(([mode, keepInViewport, keepVertically]) => {
    directions.forEach((containerDirection) => {
      directions.forEach((documentDirection) => {
        // Fits beside the point, fits on one side only, wider than the viewport.
        [120, 200, 400].forEach((width) => {
          // Fits below, fits above only, fits neither way, taller than the viewport.
          [100, 290, 372, 500].forEach((height) => {
            // On the top edge, mid-viewport with a fraction, near the bottom (280 fits below a 100px
            // menu by `innerHeight` and not by `clientHeight`), and exactly on each fit boundary:
            // the last top that fits below, and the first that fits above.
            [0, 123.7, 280, 300, VIEWPORT_HEIGHT - height, height].forEach((top) => {
              // Near each edge, with a fraction, and exactly on each fit boundary: the first left
              // that fits on the left, and the last that fits on the right with and without an anchor.
              [10, 150.9, 310, width, VIEWPORT_WIDTH - width, VIEWPORT_WIDTH - width - ANCHOR.width].forEach((left) => {
                surfaces.forEach(([offsets, parentInsets]) => {
                  // A scrolled window, with a fraction; an RTL document scrolls to a negative x.
                  const scrolled = { x: documentDirection === 'rtl' ? -1000.5 : 1000.5, y: 500.5 };

                  [{ x: 0, y: 0 }, scrolled].forEach((scroll) => {
                    [false, true].forEach((asEvent) => {
                      cases.push({
                        mode,
                        keepInViewport,
                        keepVertically,
                        containerDirection,
                        documentDirection,
                        width,
                        height,
                        top,
                        left,
                        anchor: parentInsets || asEvent ? ANCHOR : { width: 0, height: 0 },
                        scroll,
                        offsets,
                        parentInsets,
                        // A horizontal scrollbar: `innerHeight` counts it, `clientHeight` does not.
                        scrollbar: height === 372 || height === 100 ? 17 : 0,
                        asEvent,
                      });
                    });
                  });
                });
              });
            });
          });
        });
      });
    });
  });

  return cases;
}

describe('computeMenuPosition against the menu library\'s Positioner', () => {
  let parentMenu: HTMLElement;

  beforeEach(() => {
    parentMenu = createParentMenu();
  });

  afterEach(() => {
    parentMenu.remove();
    delete (document.documentElement as { clientWidth?: number }).clientWidth;
    delete (document.documentElement as { clientHeight?: number }).clientHeight;
    document.documentElement.style.removeProperty('direction');
    declare(window, 'scrollX', 0);
    declare(window, 'scrollY', 0);
    declare(window, 'innerHeight', 768);
    declare(window, 'innerWidth', 1024);
  });

  it('reads the parent menu\'s insets the way this test declares them', () => {
    // The comparison below is only as good as the insets jsdom hands the positioner.
    const master = window.getComputedStyle(parentMenu.querySelector('.ht_master') as Element);
    const core = window.getComputedStyle(parentMenu.querySelector('.htCore') as Element);

    expect({
      paddingTop: Number.parseInt(master.paddingTop, 10),
      borderTop: Number.parseInt(master.borderTop, 10),
      borderLeft: Number.parseInt(core.borderLeftWidth, 10),
      borderRight: Number.parseInt(core.borderRightWidth, 10),
    }).toEqual(INSETS);
  });

  it.each(MODES.map(([mode]) => mode))('writes what the Positioner writes in mode %s', (mode) => {
    const cases = buildCases().filter(c => c.mode === mode);
    const mismatches: string[] = [];

    cases.forEach((c) => {
      const expected = placeWithPositioner(c, parentMenu);
      const computed = computeMenuPosition(toInput(c));

      if (computed.top !== expected.top || computed.left !== expected.left) {
        mismatches.push(`${JSON.stringify(c)}: computed (${computed.top}, ${computed.left}), ` +
          `positioner (${expected.top}, ${expected.left})`);
      }
    });

    expect(cases.length).toBe(20736);
    expect(mismatches.slice(0, 5)).toEqual([]);
  });

  it('places a menu with both flags on as mode fit, not as mode below', () => {
    // `keepInViewport` comes first in the positioner, so the vertical-only flag changes nothing.
    const cases = buildCases().filter(c => c.mode === 'fit');
    const mismatches: string[] = [];
    let differsFromBelow = 0;

    cases.forEach((c) => {
      const expected = placeWithPositioner({ ...c, keepVertically: true }, parentMenu);
      const fit = computeMenuPosition(toInput(c));
      const below = computeMenuPosition(toInput({ ...c, mode: 'below' }));

      if (fit.top !== expected.top || fit.left !== expected.left) {
        mismatches.push(`${JSON.stringify(c)}: fit (${fit.top}, ${fit.left}), ` +
          `positioner (${expected.top}, ${expected.left})`);
      }

      if (below.top !== expected.top || below.left !== expected.left) {
        differsFromBelow += 1;
      }
    });

    expect(mismatches.slice(0, 5)).toEqual([]);
    // The two modes do write different pixels on this grid of inputs, so the check above can fail.
    expect(differsFromBelow).toBeGreaterThan(1000);
  });
});
