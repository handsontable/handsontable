import { getViewportBox } from '../geometry';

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
 * @returns {{ probes: number }} How many probes were measured.
 */
function setUpPage(layout: {
  innerWidth: number;
  clientWidth: number;
  clientHeight: number;
  scrollX?: number;
  gutter?: string;
  probe?: { left: number, width: number };
}): { probes: number } {
  const result = { probes: 0 };
  const { documentElement } = document;

  Object.defineProperty(window, 'innerWidth', { value: layout.innerWidth, configurable: true });
  Object.defineProperty(window, 'scrollX', { value: layout.scrollX ?? 0, configurable: true });
  Object.defineProperty(documentElement, 'clientWidth', { value: layout.clientWidth, configurable: true });
  Object.defineProperty(documentElement, 'clientHeight', { value: layout.clientHeight, configurable: true });

  const style = Object.assign(document.createElement('div').style, { scrollbarGutter: layout.gutter ?? 'auto' });

  jest.spyOn(window, 'getComputedStyle').mockImplementation(() => style);
  jest.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockImplementation(() => {
    result.probes += 1;

    const { left, width } = layout.probe ?? { left: 0, width: 0 };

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
  });

  it('counts a window scroll in the origin only', () => {
    setUpPage({ innerWidth: 1000, clientWidth: 1000, clientHeight: 700, scrollX: 120 });

    expect(getViewportBox(document, window)).toEqual({ left: 0, top: 0, right: 1000, bottom: 700, originX: -120 });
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

  it('does not run the probe for a plain stable gutter, which clientWidth already counts', () => {
    const page = setUpPage({ innerWidth: 1000, clientWidth: 1000, clientHeight: 700, gutter: 'stable' });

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
    });

    // Page x = 0 sits 215px from the viewport's left edge: the 15px gutter plus the 200px the page scrolled.
    expect(getViewportBox(document, window).originX).toBe(215);
  });

  it('falls back to the viewport when the probe measures nothing', () => {
    setUpPage({ innerWidth: 1000, clientWidth: 985, clientHeight: 700, probe: { left: 0, width: 0 } });

    expect(getViewportBox(document, window)).toEqual({ left: 0, top: 0, right: 985, bottom: 700, originX: 0 });
  });
});
