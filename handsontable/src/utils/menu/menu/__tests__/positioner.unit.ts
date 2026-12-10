import { Positioner } from '../positioner';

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
 * `Positioner` places a menu from the room around a point. jsdom lays nothing out, so the menu's width
 * and the viewport's are declared here; the placement arithmetic is what is under test.
 */
describe('Positioner', () => {
  const VIEWPORT_WIDTH = 320;
  const VIEWPORT_HEIGHT = 390;
  let container: HTMLElement;

  /**
   * Declares the width of the menu container and the viewport, and the window's horizontal scroll. The
   * menu's own direction is set on the container, the document's on the root element.
   *
   * @param {number} menuWidth The menu's `offsetWidth`.
   * @param {number} scrollX The window's horizontal scroll offset.
   * @param {'ltr' | 'rtl'} documentDir The direction of the document, which decides the way it scrolls.
   */
  function layOut(menuWidth: number, scrollX = 0, documentDir: 'ltr' | 'rtl' = 'ltr') {
    document.documentElement.style.direction = documentDir;
    Object.defineProperty(container, 'offsetWidth', { value: menuWidth, configurable: true });
    Object.defineProperty(window, 'scrollX', { value: scrollX, configurable: true, writable: true });
    Object.defineProperty(document.documentElement, 'clientWidth', {
      value: VIEWPORT_WIDTH,
      configurable: true,
    });
  }

  /**
   * Opens a menu at a point of the viewport and reads where the positioner put its left edge.
   *
   * @param {Positioner} positioner The positioner under test.
   * @param {number} left The point's x in viewport coordinates.
   * @returns {number} The menu's `style.left`, in page coordinates.
   */
  function leftAfterOpeningAt(positioner: Positioner, left: number) {
    positioner.setElement(container).updatePosition({ top: 100, left });

    return Number.parseFloat(container.style.left);
  }

  /**
   * Declares the height of the menu container and the viewport, and the window's vertical scroll. The
   * viewport is `VIEWPORT_WIDTH` wide and the menu has no width, so the horizontal clamp has nothing to
   * move and only `style.top` is under test.
   *
   * @param {number} menuHeight The menu's `offsetHeight`.
   * @param {number} scrollY The window's vertical scroll offset.
   */
  function layOutVertically(menuHeight: number, scrollY = 0) {
    Object.defineProperty(container, 'offsetHeight', { value: menuHeight, configurable: true });
    Object.defineProperty(window, 'scrollY', { value: scrollY, configurable: true, writable: true });
    // `fitsBelow()` picks the side from `innerHeight`, and the clamp holds the menu to `clientHeight`.
    Object.defineProperty(window, 'innerHeight', { value: VIEWPORT_HEIGHT, configurable: true, writable: true });
    Object.defineProperty(document.documentElement, 'clientHeight', {
      value: VIEWPORT_HEIGHT,
      configurable: true,
    });
    Object.defineProperty(document.documentElement, 'clientWidth', {
      value: VIEWPORT_WIDTH,
      configurable: true,
    });
  }

  /**
   * Opens a menu at a point of the viewport and reads where the positioner put its top edge.
   *
   * @param {Positioner} positioner The positioner under test.
   * @param {number} top The point's y in viewport coordinates.
   * @returns {number} The menu's `style.top`, in page coordinates.
   */
  function topAfterOpeningAt(positioner: Positioner, top: number) {
    positioner.setElement(container).updatePosition({ top, left: 10 });

    return Number.parseFloat(container.style.top);
  }

  /**
   * Lays the container out the way a browser lays out an absolutely positioned element whose
   * containing block's padding box starts at `origin` in page coordinates: its viewport box is its
   * inline `left` and `top` plus that origin, less the window's scroll.
   *
   * @param {{ x: number, y: number }} origin The containing block's padding box in page coordinates.
   */
  function placeContainingBlockAt(origin: { x: number, y: number }) {
    container.getBoundingClientRect = () => viewportBox(
      Number.parseFloat(container.style.left) + origin.x - window.scrollX,
      Number.parseFloat(container.style.top) + origin.y - window.scrollY,
      container.offsetWidth,
      container.offsetHeight,
    );
  }

  beforeEach(() => {
    container = document.createElement('div');
    document.body.appendChild(container);
    placeContainingBlockAt({ x: 0, y: 0 });
  });

  afterEach(() => {
    container.remove();
    delete (document.documentElement as { clientWidth?: number }).clientWidth;
    delete (document.documentElement as { clientHeight?: number }).clientHeight;
    document.documentElement.style.removeProperty('direction');
    Object.defineProperty(window, 'scrollX', { value: 0, configurable: true, writable: true });
    Object.defineProperty(window, 'scrollY', { value: 0, configurable: true, writable: true });
    Object.defineProperty(window, 'innerHeight', { value: 768, configurable: true, writable: true });
  });

  describe('keeping a menu inside the viewport', () => {
    it('should leave a menu that fits on the inline-end side where the right-side placement put it', () => {
      layOut(200);

      expect(leftAfterOpeningAt(new Positioner(true), 10)).toBe(10);
    });

    it('should pull a menu that fits on neither side back to the left edge in LTR', () => {
      layOut(200);

      // 150 + 200 passes the viewport on the right, and 150 - 200 starts left of it.
      expect(leftAfterOpeningAt(new Positioner(true), 150)).toBe(0);
    });

    it('should pull a menu that fits on neither side back to the right edge in RTL', () => {
      container.dir = 'rtl';
      layOut(200, 0, 'rtl');

      // 150 is less than the menu's width, so there is no room on the left, and 150 + 200 passes the right edge.
      expect(leftAfterOpeningAt(new Positioner(true), 150)).toBe(VIEWPORT_WIDTH - 200);
    });

    it('should keep the left edge of a menu wider than the viewport in LTR', () => {
      layOut(400);

      expect(leftAfterOpeningAt(new Positioner(true), 150)).toBe(0);
    });

    it('should keep the right edge of a menu wider than the viewport in RTL', () => {
      container.dir = 'rtl';
      layOut(400, 0, 'rtl');

      expect(leftAfterOpeningAt(new Positioner(true), 150)).toBe(VIEWPORT_WIDTH - 400);
    });

    it('should keep the left edge of a menu wider than the viewport in an RTL grid on an LTR page', () => {
      container.dir = 'rtl';
      layOut(400);

      // An LTR page can not scroll to a negative x, so the strip left of 0 would be out of reach for good.
      expect(leftAfterOpeningAt(new Positioner(true), 150)).toBe(0);
    });

    it('should keep the right edge of a menu wider than the viewport in an LTR grid on an RTL page', () => {
      layOut(400, 0, 'rtl');

      expect(leftAfterOpeningAt(new Positioner(true), 150)).toBe(VIEWPORT_WIDTH - 400);
    });

    it('should measure the viewport from the window\'s scroll offset', () => {
      layOut(200, 1000);

      // The point is 150px into the viewport, which is 1150 in the page, and the viewport starts at 1000.
      expect(leftAfterOpeningAt(new Positioner(true), 150)).toBe(1000);
    });

    it('should measure the viewport from a negative scroll offset in an RTL document', () => {
      container.dir = 'rtl';
      layOut(200, -1000, 'rtl');

      // The viewport spans -1000 to -680, so the menu's right edge may not pass -680.
      expect(leftAfterOpeningAt(new Positioner(true), 150)).toBe(-1000 + VIEWPORT_WIDTH - 200);
    });

    it('should not move a menu when the viewport is not kept', () => {
      layOut(200);

      expect(leftAfterOpeningAt(new Positioner(false), 150)).toBe(150);
    });
  });

  describe('keeping a menu inside the viewport vertically', () => {
    it('should leave a menu that fits below the point where the below placement put it', () => {
      layOutVertically(200);

      // One pixel under the point, which is the below placement's own offset.
      expect(topAfterOpeningAt(new Positioner(true), 100)).toBe(101);
    });

    it('should open a menu below the point when it fits both below and above', () => {
      layOutVertically(50);

      // 290px below the point and 100px above it, so only the order of the two checks puts the menu below.
      expect(topAfterOpeningAt(new Positioner(true), 100)).toBe(101);
    });

    it('should leave a menu that fits above the point where the above placement put it', () => {
      layOutVertically(200);

      // 350 + 200 passes the viewport at the bottom, and the menu's bottom edge goes on the point.
      expect(topAfterOpeningAt(new Positioner(true), 350)).toBe(150);
    });

    it('should pull a menu that fits neither below nor above up to the bottom edge', () => {
      layOutVertically(372);

      // 123 + 372 passes the viewport at the bottom, and 123 is less than the menu's height.
      expect(topAfterOpeningAt(new Positioner(true), 123)).toBe(VIEWPORT_HEIGHT - 372);
    });

    it('should keep the top edge of a menu taller than the viewport', () => {
      layOutVertically(542);

      expect(topAfterOpeningAt(new Positioner(true), 27)).toBe(0);
    });

    it('should keep the bottom edge of the menu above a horizontal scrollbar', () => {
      const SCROLLBAR_HEIGHT = 17;

      layOutVertically(372);
      // `innerHeight` still counts the scrollbar, `clientHeight` does not.
      Object.defineProperty(document.documentElement, 'clientHeight', {
        value: VIEWPORT_HEIGHT - SCROLLBAR_HEIGHT,
        configurable: true,
      });

      expect(topAfterOpeningAt(new Positioner(true), 123)).toBe(VIEWPORT_HEIGHT - SCROLLBAR_HEIGHT - 372);
    });

    it('should measure the viewport from the window\'s scroll offset', () => {
      layOutVertically(372, 1000);

      // The point is 123px into the viewport, which is 1123 in the page, and the viewport starts at 1000.
      expect(topAfterOpeningAt(new Positioner(true), 123)).toBe(1000 + VIEWPORT_HEIGHT - 372);
    });

    it('should not move a menu when the viewport is not kept', () => {
      layOutVertically(372);

      expect(topAfterOpeningAt(new Positioner(false), 123)).toBe(124);
    });
  });

  describe('keeping only the vertical edges of a menu inside the viewport', () => {
    it('should leave a menu that fits below the point where the below placement put it', () => {
      layOutVertically(200);

      expect(topAfterOpeningAt(new Positioner(false, true), 100)).toBe(101);
    });

    it('should pull a menu that would end below the viewport up to the bottom edge, not above the point', () => {
      layOutVertically(200);

      // The keeping mode puts this menu above the point (150); this one stays below it and is pulled up.
      expect(topAfterOpeningAt(new Positioner(false, true), 350)).toBe(VIEWPORT_HEIGHT - 200);
    });

    it('should keep the top edge of a menu taller than the viewport', () => {
      layOutVertically(542);

      expect(topAfterOpeningAt(new Positioner(false, true), 27)).toBe(0);
    });

    it('should measure the viewport from the window\'s scroll offset', () => {
      layOutVertically(372, 1000);

      expect(topAfterOpeningAt(new Positioner(false, true), 123)).toBe(1000 + VIEWPORT_HEIGHT - 372);
    });

    it('should not move the menu sideways', () => {
      layOutVertically(200);
      // Wider than the viewport: the keeping mode would move it to the left edge.
      Object.defineProperty(container, 'offsetWidth', { value: VIEWPORT_WIDTH + 80, configurable: true });

      expect(leftAfterOpeningAt(new Positioner(false, true), 150)).toBe(150);
      expect(leftAfterOpeningAt(new Positioner(true), 150)).toBe(0);
    });
  });

  describe('reading the viewport after the menu is placed', () => {
    const SCROLLBAR = 15;

    /**
     * Makes the viewport's client size depend on whether the menu has its top yet, as a page with
     * space-taking scrollbars does: a menu that was just shown sits below the page's content and
     * makes the document overflow, so both scrollbars are drawn until the menu's top is written.
     */
    function growScrollbarsUntilTheMenuIsPlaced() {
      const isUnplaced = () => container.style.top === '';

      Object.defineProperty(document.documentElement, 'clientWidth', {
        get: () => VIEWPORT_WIDTH - (isUnplaced() ? SCROLLBAR : 0),
        configurable: true,
      });
      Object.defineProperty(document.documentElement, 'clientHeight', {
        get: () => VIEWPORT_HEIGHT - (isUnplaced() ? SCROLLBAR : 0),
        configurable: true,
      });
      Object.defineProperty(window, 'innerHeight', { value: VIEWPORT_HEIGHT, configurable: true, writable: true });
    }

    it('should pick the inline side from the width the viewport has once the top is written', () => {
      Object.defineProperty(container, 'offsetWidth', { value: 200, configurable: true });
      Object.defineProperty(container, 'offsetHeight', { value: 100, configurable: true });
      growScrollbarsUntilTheMenuIsPlaced();

      // 110 + 200 fits the 320px viewport, and does not fit the 305px one the scrollbar leaves.
      new Positioner(true).setElement(container).updatePosition({ top: 100, left: 110 });

      expect(Number.parseFloat(container.style.left)).toBe(110);
    });

    it('should clamp to the edges the viewport has once the top is written', () => {
      Object.defineProperty(container, 'offsetWidth', { value: 200, configurable: true });
      Object.defineProperty(container, 'offsetHeight', { value: 372, configurable: true });
      growScrollbarsUntilTheMenuIsPlaced();

      // The menu fits on no side of the point, so both clamps decide where it lands.
      new Positioner(true).setElement(container).updatePosition({ top: 123, left: 150 });

      expect(Number.parseFloat(container.style.top)).toBe(VIEWPORT_HEIGHT - 372);
      expect(Number.parseFloat(container.style.left)).toBe(0);
    });

    it('should clamp a vertically kept menu to the height the viewport has once the top is written', () => {
      Object.defineProperty(container, 'offsetWidth', { value: 200, configurable: true });
      Object.defineProperty(container, 'offsetHeight', { value: 200, configurable: true });
      growScrollbarsUntilTheMenuIsPlaced();

      new Positioner(false, true).setElement(container).updatePosition({ top: 350, left: 10 });

      expect(Number.parseFloat(container.style.top)).toBe(VIEWPORT_HEIGHT - 200);
    });

    it('should keep the scroll offset of the placement for a side set afterwards', () => {
      Object.defineProperty(container, 'offsetWidth', { value: 200, configurable: true });
      Object.defineProperty(container, 'offsetHeight', { value: 100, configurable: true });
      Object.defineProperty(document.documentElement, 'clientWidth', { value: VIEWPORT_WIDTH, configurable: true });
      Object.defineProperty(document.documentElement, 'clientHeight', { value: VIEWPORT_HEIGHT, configurable: true });
      Object.defineProperty(window, 'scrollY', { value: 1000, configurable: true, writable: true });

      const positioner = new Positioner(true).setElement(container);

      positioner.updatePosition({ top: 100, left: 10 });
      // The window scrolls on; the point was read at 1000.
      Object.defineProperty(window, 'scrollY', { value: 1400, configurable: true, writable: true });
      positioner.setPositionBelowCursor();

      expect(Number.parseFloat(container.style.top)).toBe(1000 + 100 + 1);
    });
  });

  describe('writing the position from the containing block', () => {
    it('should write the page position less the origin of a containing block moved and scrolled', () => {
      layOutVertically(100, 40);
      layOut(200, 10);
      placeContainingBlockAt({ x: 37, y: 230 });

      new Positioner(false).setElement(container).updatePosition({ top: 100, left: 50 });

      expect(Number.parseFloat(container.style.top)).toBe(40 + 100 + 1 - 230);
      expect(Number.parseFloat(container.style.left)).toBe(10 + 50 - 37);
      expect(container.getBoundingClientRect().top).toBe(100 + 1);
      expect(container.getBoundingClientRect().left).toBe(50);
    });

    it('should leave out the container\'s own margins from the origin', () => {
      layOutVertically(100);
      layOut(200);
      container.style.margin = '6px 0 0 4px';
      container.getBoundingClientRect = () => viewportBox(
        Number.parseFloat(container.style.left) + 4,
        Number.parseFloat(container.style.top) + 6,
        200,
        100,
      );

      new Positioner(false).setElement(container).updatePosition({ top: 100, left: 50 });

      expect(Number.parseFloat(container.style.top)).toBe(100 + 1);
      expect(Number.parseFloat(container.style.left)).toBe(50);
    });

    it('should keep the origin of the placement for a side set afterwards', () => {
      layOutVertically(100);
      layOut(200);
      placeContainingBlockAt({ x: 20, y: 300 });

      const positioner = new Positioner(true).setElement(container);

      positioner.updatePosition({ top: 100, left: 10 });
      positioner.setPositionBelowCursor();
      positioner.setPositionOnRightOfCursor();

      expect(Number.parseFloat(container.style.top)).toBe(100 + 1 - 300);
      expect(Number.parseFloat(container.style.left)).toBe(10 - 20);
    });

    it('should read the origin of a placed menu from its position, without moving it to 0, 0', () => {
      layOutVertically(100);
      layOut(200);
      placeContainingBlockAt({ x: 20, y: 300 });

      const positioner = new Positioner(false).setElement(container);

      positioner.updatePosition({ top: 100, left: 10 });

      const observer = new MutationObserver(() => {});

      observer.observe(container, { attributes: true, attributeFilter: ['style'], attributeOldValue: true });
      positioner.updatePosition({ top: 150, left: 60 });

      const states = observer.takeRecords().map(record => record.oldValue ?? '');

      observer.disconnect();

      expect(states.slice(1).filter(state => /left: 0px|top: 0px/.test(state))).toEqual([]);
      expect(Number.parseFloat(container.style.top)).toBe(150 + 1 - 300);
      expect(Number.parseFloat(container.style.left)).toBe(60 - 20);
    });
  });

  describe('reading the point of an event', () => {
    /**
     * Opens a menu at an event dispatched on an element of the page, and reads where the positioner put it.
     *
     * @param {Event} event The event, not yet dispatched.
     * @returns {{ top: number, left: number }} The menu's `style.top` and `style.left`.
     */
    function placeAtEvent(event: Event) {
      const target = document.createElement('span');

      document.body.appendChild(target);
      target.dispatchEvent(event);
      new Positioner(false).setElement(container).updatePosition(event);
      target.remove();

      return {
        top: Number.parseFloat(container.style.top),
        left: Number.parseFloat(container.style.left),
      };
    }

    it('should place a menu at the page point of an event that carries no viewport point', () => {
      layOutVertically(100, 40);
      layOut(200, 15);

      const pagePoint = Object.assign(new Event('contextmenu'), { pageX: 75, pageY: 120 });
      const clientPoint = new MouseEvent('contextmenu', { clientX: 75 - 15, clientY: 120 - 40 });

      expect(placeAtEvent(pagePoint)).toEqual(placeAtEvent(clientPoint));
      expect(placeAtEvent(pagePoint).left).toBe(75);
    });
  });
});
