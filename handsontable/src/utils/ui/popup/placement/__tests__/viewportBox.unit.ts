import { getViewportBox, getObserverRootBox, getVisibleRangeX } from '../geometry';

/**
 * Gives the jsdom window the sizes and the scroll a case states, and makes every probe the box reader
 * appends report the rectangle the case names. jsdom lays out nothing, so the probe's rectangle is what a
 * browser would have laid out.
 *
 * @param {object} layout What the page looks like.
 * @param {number} layout.innerWidth The window's width with its scrollbars.
 * @param {number} layout.clientWidth The root element's client width.
 * @param {number} layout.clientHeight The root element's client height.
 * @param {number} [layout.scrollX] The window's horizontal scroll offset.
 * @param {string} [layout.gutter] The root's computed `scrollbar-gutter`.
 * @param {{ left: number, width: number }} [layout.probe] The rectangle of a `fixed` probe, when it is measured.
 * @param {number} [layout.rootLeft] The root element's own left edge. A page with nothing between the viewport
 * and the page has it at the negated scroll offset, which is the default.
 * @param {{ left: number, width: number }} [layout.pageProbe] The rectangle of an `absolute` probe.
 * @returns {{ probes: number, pageProbes: number }} How many `fixed` and how many `absolute` probes were measured.
 */
function setUpPage(layout: {
  innerWidth: number;
  clientWidth: number;
  clientHeight: number;
  scrollX?: number;
  gutter?: string;
  probe?: { left: number, width: number };
  rootLeft?: number;
  pageProbe?: { left: number, width: number };
}): { probes: number, pageProbes: number } {
  const result = { probes: 0, pageProbes: 0 };
  const { documentElement } = document;

  Object.defineProperty(window, 'innerWidth', { value: layout.innerWidth, configurable: true });
  Object.defineProperty(window, 'scrollX', { value: layout.scrollX ?? 0, configurable: true });
  Object.defineProperty(documentElement, 'clientWidth', { value: layout.clientWidth, configurable: true });
  Object.defineProperty(documentElement, 'clientHeight', { value: layout.clientHeight, configurable: true });

  const style = Object.assign(document.createElement('div').style, { scrollbarGutter: layout.gutter ?? 'auto' });

  jest.spyOn(window, 'getComputedStyle').mockImplementation(() => style);
  jest.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockImplementation(function(this: HTMLElement) {
    let rect = { left: 0, width: 0 };

    if (this === documentElement) {
      rect = { left: layout.rootLeft ?? -(layout.scrollX ?? 0), width: layout.clientWidth };
    } else if (this.style.position === 'absolute') {
      result.pageProbes += 1;
      rect = layout.pageProbe ?? rect;
    } else {
      result.probes += 1;
      rect = layout.probe ?? rect;
    }

    const { left, width } = rect;

    return { left, width, right: left + width, top: 0, bottom: 0, height: 0, x: left, y: 0, toJSON: () => ({}) };
  });

  return result;
}

describe('getViewportBox', () => {
  afterEach(() => {
    jest.restoreAllMocks();
  });

  it('is the root element\'s client area on a page with nothing reserved, and measures no probe', () => {
    const page = setUpPage({ innerWidth: 1000, clientWidth: 1000, clientHeight: 700 });

    expect(getViewportBox(document, window)).toEqual({ left: 0, top: 0, right: 1000, bottom: 700, originX: 0 });
    expect(page.probes).toBe(0);
    expect(page.pageProbes).toBe(0);
  });

  it('counts a window scroll in the origin only, and measures no probe for it', () => {
    const page = setUpPage({ innerWidth: 1000, clientWidth: 1000, clientHeight: 700, scrollX: 120 });

    expect(getViewportBox(document, window)).toEqual({ left: 0, top: 0, right: 1000, bottom: 700, originX: -120 });
    expect(page.pageProbes).toBe(0);
  });

  it('reads the origin of a page with a gutter from the box and the scroll, with no page probe', () => {
    const page = setUpPage({
      innerWidth: 1000,
      clientWidth: 1000,
      clientHeight: 700,
      scrollX: 50,
      gutter: 'stable both-edges',
      probe: { left: 15, width: 970 },
      rootLeft: 15 - 50,
    });

    expect(getViewportBox(document, window).originX).toBe(15 - 50);
    expect(page.pageProbes).toBe(0);
  });

  describe('a transformed root element', () => {
    it('reads the origin from a page probe, where no scrollbar or gutter runs the box probe', () => {
      const page = setUpPage({
        innerWidth: 1000, clientWidth: 1000, clientHeight: 700, rootLeft: 20, pageProbe: { left: 20, width: 1 },
      });

      expect(getViewportBox(document, window).originX).toBe(20);
      expect(page.pageProbes).toBe(1);
    });

    it('does not take the window\'s scroll off twice: the box already moves with it', () => {
      const page = setUpPage({
        innerWidth: 1000,
        clientWidth: 985,
        clientHeight: 700,
        scrollX: 50,
        // The root element is the containing block of the `fixed` probe, and sits at 20 less the scroll.
        probe: { left: 20 - 50, width: 985 },
        rootLeft: 20 - 50,
        pageProbe: { left: 20 - 50, width: 1 },
      });

      const box = getViewportBox(document, window);

      expect(box.left).toBe(-30);
      // Page x = 0 is where the box's left edge is, whatever the scroll: -80 would be the scroll taken off twice.
      expect(box.originX).toBe(-30);
      expect(page.pageProbes).toBe(1);
    });

    it('falls back to the box less the scroll when the page probe measures nothing', () => {
      setUpPage({
        innerWidth: 1000,
        clientWidth: 1000,
        clientHeight: 700,
        scrollX: 50,
        rootLeft: 20 - 50,
        pageProbe: { left: 0, width: 0 },
      });

      expect(getViewportBox(document, window).originX).toBe(-50);
    });
  });

  it('runs the probe when the window is wider than the root, and starts after a gutter on the left', () => {
    const page = setUpPage({
      innerWidth: 1000, clientWidth: 985, clientHeight: 700, probe: { left: 15, width: 985 },
    });

    expect(getViewportBox(document, window)).toEqual({ left: 15, top: 0, right: 1000, bottom: 700, originX: 15 });
    expect(page.probes).toBeGreaterThan(0);
  });

  it('runs the probe for a gutter on both edges that no scrollbar fills (the window and the root are as wide)', () => {
    const page = setUpPage({
      innerWidth: 1000,
      clientWidth: 1000,
      clientHeight: 700,
      gutter: 'stable both-edges',
      probe: { left: 15, width: 970 },
    });

    expect(getViewportBox(document, window)).toEqual({ left: 15, top: 0, right: 985, bottom: 700, originX: 15 });
    expect(page.probes).toBeGreaterThan(0);
  });

  it('runs the probe for a gutter on one edge on a page that does not overflow, which clientWidth does not count', () => {
    // No scrollbar is drawn, so the window and the root are as wide, while the gutter narrows the fixed box.
    const page = setUpPage({
      innerWidth: 1000,
      clientWidth: 1000,
      clientHeight: 700,
      gutter: 'stable',
      probe: { left: 0, width: 985 },
    });

    expect(getViewportBox(document, window)).toEqual({ left: 0, top: 0, right: 985, bottom: 700, originX: 0 });
    expect(page.probes).toBeGreaterThan(0);
  });

  it('does not run the probe when the root reserves no gutter and the window is as wide as the root', () => {
    const page = setUpPage({ innerWidth: 1000, clientWidth: 1000, clientHeight: 700, gutter: 'auto' });

    getViewportBox(document, window);

    expect(page.probes).toBe(0);
  });

  it('measures the origin of an RTL page scrolled toward its inline end from the box, not from the scroll', () => {
    setUpPage({
      innerWidth: 1000,
      clientWidth: 1000,
      clientHeight: 700,
      scrollX: -200,
      gutter: 'stable both-edges',
      probe: { left: 15, width: 970 },
      rootLeft: 15 + 200,
    });

    // Page x = 0 sits 215px from the viewport's left edge: the 15px gutter plus the 200px the page scrolled.
    expect(getViewportBox(document, window).originX).toBe(215);
  });

  describe('getObserverRootBox', () => {
    it('is the viewport box on a page with nothing reserved', () => {
      setUpPage({ innerWidth: 1000, clientWidth: 1000, clientHeight: 700 });

      expect(getObserverRootBox(document, window)).toEqual({ left: 0, top: 0, right: 1000, bottom: 700 });
    });

    it('starts after a gutter on both edges, which the observer root leaves out', () => {
      setUpPage({
        innerWidth: 1000,
        clientWidth: 985,
        clientHeight: 700,
        gutter: 'stable both-edges',
        probe: { left: 15, width: 970 },
      });

      expect(getObserverRootBox(document, window)).toEqual({ left: 15, top: 0, right: 970 + 15, bottom: 700 });
    });

    it('stops at the root element\'s client area when a transformed root element spans past it', () => {
      // A classic scrollbar of 15px on the right runs the probe: the window is wider than the root.
      setUpPage({
        innerWidth: 1015,
        clientWidth: 1000,
        clientHeight: 700,
        probe: { left: 20, width: 1000 },
        pageProbe: { left: 20, width: 1 },
        rootLeft: 20,
      });

      // The viewport box is the transformed root's rectangle (20 to 1020), the observer's root is not.
      expect(getViewportBox(document, window).right).toBe(1020);
      expect(getObserverRootBox(document, window).right).toBe(1000);
    });
  });

  describe('getVisibleRangeX', () => {
    afterEach(() => {
      document.documentElement.style.transform = '';
    });

    it('is the box where nothing makes the root element the box', () => {
      setUpPage({
        innerWidth: 1000,
        clientWidth: 985,
        clientHeight: 700,
        gutter: 'stable both-edges',
        probe: { left: 15, width: 970 },
      });

      expect(getVisibleRangeX(document, window, { left: 15, right: 985 })).toEqual({ left: 15, right: 985 });
    });

    it('does not follow the box of a transformed root element, which moves with the transform and the scroll', () => {
      setUpPage({ innerWidth: 1015, clientWidth: 1000, clientHeight: 700, probe: { left: 70, width: 1000 } });
      document.documentElement.style.transform = 'translateX(20px)';
      // The real `getComputedStyle` reports the transform, where the page's mock does not.
      jest.restoreAllMocks();

      expect(getVisibleRangeX(document, window, { left: 70, right: 1070 })).toEqual({ left: 0, right: 1000 });
    });
  });

  it('falls back to the viewport when the probe measures nothing', () => {
    setUpPage({ innerWidth: 1000, clientWidth: 985, clientHeight: 700, probe: { left: 0, width: 0 } });

    expect(getViewportBox(document, window)).toEqual({ left: 0, top: 0, right: 985, bottom: 700, originX: 0 });
  });
});
