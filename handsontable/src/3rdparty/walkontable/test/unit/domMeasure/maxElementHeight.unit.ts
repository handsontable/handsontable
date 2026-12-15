import { measureMaxElementHeight } from '../../../src/domMeasure/maxElementHeight';

describe('measureMaxElementHeight', () => {
  // jsdom lays nothing out, so the browser's answer is played by the `offsetHeight` getter.
  let limit: number;
  let heightPastLimit: 'cut' | 'collapsed';
  // How far down a sticky child follows the scroll.
  let stickyReach: number;
  let rootWindow: Window & typeof globalThis;
  let measurements: number;
  let rootDocument: Document;
  let grid: HTMLElement;

  beforeEach(() => {
    limit = 33554428;
    heightPastLimit = 'cut';
    stickyReach = Infinity;
    measurements = 0;
    // A document of its own for each test: the limits are kept per document.
    const frame = document.createElement('iframe');

    document.body.appendChild(frame);
    rootDocument = frame.contentDocument as Document;
    rootWindow = rootDocument.defaultView as Window & typeof globalThis;
    grid = rootDocument.createElement('div');
    rootDocument.body.appendChild(grid);

    Object.defineProperty(rootWindow.HTMLElement.prototype, 'offsetHeight', {
      configurable: true,
      get(this: HTMLElement) {
        const height = parseFloat(this.style.height);

        measurements += 1;

        if (height <= limit) {
          return height;
        }

        return heightPastLimit === 'cut' ? limit : 0;
      },
    });
    Object.defineProperty(rootWindow.HTMLElement.prototype, 'offsetTop', {
      configurable: true,
      get(this: HTMLElement) {
        return Math.min(this.parentElement?.offsetHeight ?? 0, stickyReach);
      },
    });
  });

  afterEach(() => {
    document.body.innerHTML = '';
  });

  it('should return the height the browser gave the probe, and leave nothing behind', () => {
    expect(measureMaxElementHeight(grid)).toBe(33554428);
    expect(Array.from(rootDocument.body.children)).toEqual([grid]);
  });

  it('should find the limit of a browser that gives no height at all past it (Firefox)', () => {
    limit = 17895697;
    heightPastLimit = 'collapsed';

    const height = measureMaxElementHeight(grid);

    expect(height).toBeLessThanOrEqual(17895697);
    expect(height).toBeGreaterThan(17895697 - 1000);
    expect(Array.from(rootDocument.body.children)).toEqual([grid]);
  });

  it('should stop where a sticky child no longer follows the scroll (Firefox)', () => {
    limit = 17895697;
    heightPastLimit = 'collapsed';
    stickyReach = 8947848;

    expect(measureMaxElementHeight(grid)).toBe(8947848);
  });

  it('should keep the height when the page does not let the probe stick', () => {
    stickyReach = 0;

    expect(measureMaxElementHeight(grid)).toBe(33554428);
  });

  it('should measure once for the same scale', () => {
    heightPastLimit = 'collapsed';

    const height = measureMaxElementHeight(grid);
    const measurementsOfOneCall = measurements;

    expect(measureMaxElementHeight(grid)).toBe(height);
    expect(measurements).toBe(measurementsOfOneCall);
  });

  it('should measure again when the device pixel ratio changes', () => {
    measureMaxElementHeight(grid);

    Object.defineProperty(rootWindow, 'devicePixelRatio', { value: 2, configurable: true });
    limit = 16777214;

    expect(measureMaxElementHeight(grid)).toBe(16777214);
  });

  it('should measure again when the element is zoomed', () => {
    // That the probe is drawn at this zoom is pinned in `rows-past-max-element-height.spec.ts`: jsdom has no zoom.
    measureMaxElementHeight(grid);

    Object.defineProperty(grid, 'currentCSSZoom', { value: 2 });
    limit = 16777214;

    expect(measureMaxElementHeight(grid)).toBe(16777214);
  });

  it('should read the zoom off the ancestors where the browser does not tell it (WebKit on Linux)', () => {
    const shadowHost = rootDocument.createElement('div');
    const zoomed = rootDocument.createElement('div');
    const inShadow = rootDocument.createElement('div');
    const zooms = new Map<Element, string>([[shadowHost, '2'], [zoomed, '1.5']]);
    const probeZooms: string[] = [];

    jest.spyOn(rootWindow, 'getComputedStyle')
      .mockImplementation(element => ({ zoom: zooms.get(element) ?? '1' }) as unknown as CSSStyleDeclaration);
    jest.spyOn(rootWindow.CSSStyleDeclaration.prototype, 'cssText', 'set').mockImplementation((css) => {
      probeZooms.push(...(css.match(/zoom: [\d.]+/g) ?? []));
    });

    rootDocument.body.appendChild(shadowHost);
    shadowHost.attachShadow({ mode: 'open' }).appendChild(zoomed);
    zoomed.appendChild(inShadow);

    measureMaxElementHeight(inShadow);

    expect(probeZooms).toEqual(['zoom: 3']);
  });

  it('should report no limit for a document without a layout, and ask again later', () => {
    limit = 0;
    expect(measureMaxElementHeight(grid)).toBe(Infinity);

    limit = 33554428;
    expect(measureMaxElementHeight(grid)).toBe(33554428);
  });
});
