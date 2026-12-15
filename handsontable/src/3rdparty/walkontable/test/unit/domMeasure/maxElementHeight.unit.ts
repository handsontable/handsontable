import { measureMaxElementHeight } from '../../../src/domMeasure/maxElementHeight';

describe('measureMaxElementHeight', () => {
  // jsdom lays nothing out, so the browser's answer is played by the `offsetHeight` getter.
  let limit: number;
  let rootWindow: Window & typeof globalThis;
  let measurements: number;
  let rootDocument: Document;
  let grid: HTMLElement;

  beforeEach(() => {
    limit = 33554428;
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
      get() {
        measurements += 1;

        return limit;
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

  it('should measure once for the same scale', () => {
    measureMaxElementHeight(grid);
    measureMaxElementHeight(grid);

    expect(measurements).toBe(1);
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

  it('should report no limit for a document without a layout, and ask again later', () => {
    limit = 0;
    expect(measureMaxElementHeight(grid)).toBe(Infinity);

    limit = 33554428;
    expect(measureMaxElementHeight(grid)).toBe(33554428);
  });
});
