import { EditorResizeObserver } from '../editorResizeObserver';

/**
 * A stand-in for the browser's `ResizeObserver` that keeps its callback and records the calls, so a test can
 * deliver a report by hand.
 */
class FakeResizeObserver {
  static instances: FakeResizeObserver[] = [];

  callback: (entries: unknown[]) => void;

  observe = jest.fn();

  unobserve = jest.fn();

  disconnect = jest.fn();

  constructor(callback: (entries: unknown[]) => void) {
    this.callback = callback;
    FakeResizeObserver.instances.push(this);
  }

  /**
   * Delivers a report of one element's border box size.
   *
   * @param {number} inlineSize The width.
   * @param {number} blockSize The height.
   */
  report(inlineSize: number, blockSize: number) {
    this.callback([{ borderBoxSize: [{ inlineSize, blockSize }] }]);
  }
}

/**
 * Builds an element whose layout size a test sets, since jsdom lays nothing out.
 *
 * @param {{ width: number, height: number }} size The size, read on every access.
 * @returns {HTMLElement}
 */
function createElement(size: { width: number, height: number }): HTMLElement {
  const element = document.createElement('textarea');

  Object.defineProperty(element, 'offsetWidth', { get: () => size.width });
  Object.defineProperty(element, 'offsetHeight', { get: () => size.height });

  return element;
}

describe('EditorResizeObserver', () => {
  const originalResizeObserver = window.ResizeObserver;
  let size: { width: number, height: number };
  let element: HTMLElement;
  let observer: EditorResizeObserver;
  let fake: FakeResizeObserver;
  let onResize: jest.Mock;

  beforeEach(() => {
    FakeResizeObserver.instances = [];
    (window as unknown as { ResizeObserver: unknown }).ResizeObserver = FakeResizeObserver;
    size = { width: 240, height: 90 };
    element = createElement(size);
    observer = new EditorResizeObserver();
    fake = FakeResizeObserver.instances[0];
    onResize = jest.fn();
    observer.addLocalHook('resize', onResize);
    observer.setObservedElement(element);
  });

  afterEach(() => {
    (window as unknown as { ResizeObserver: unknown }).ResizeObserver = originalResizeObserver;
  });

  it('ignores a report of the size the editor was placed at, the observer\'s initial call', () => {
    observer.observe();
    fake.report(240, 90);

    expect(onResize).not.toHaveBeenCalled();
  });

  it('compares the placed size with the reported size rounded to whole pixels', () => {
    observer.observe();
    fake.report(240.4, 89.6);

    expect(onResize).not.toHaveBeenCalled();
  });

  it('reports any other size, and then forgets the placed size', () => {
    observer.observe();
    fake.report(300, 90);
    fake.report(240, 90);

    expect(onResize.mock.calls).toEqual([[300, 90], [240, 90]]);
  });

  it('records the size again on a repeated observe(), and ignores the placement\'s own write of it', () => {
    observer.observe();
    size.width = 320;
    size.height = 120;
    observer.observe();
    fake.report(320, 120);

    expect(onResize).not.toHaveBeenCalled();

    fake.report(240, 90);

    expect(onResize).toHaveBeenCalledWith(240, 90);
  });

  it('observes the element once for repeated observe() calls', () => {
    observer.observe();
    observer.observe();
    observer.observe();

    expect(fake.observe).toHaveBeenCalledTimes(1);
    expect(fake.observe).toHaveBeenCalledWith(element);
  });

  it('observes the element again after unobserve()', () => {
    observer.observe();
    observer.unobserve();
    observer.observe();

    expect(fake.unobserve).toHaveBeenCalledWith(element);
    expect(fake.observe).toHaveBeenCalledTimes(2);
  });

  it('does nothing on observe() without an element', () => {
    const bare = new EditorResizeObserver();
    const bareFake = FakeResizeObserver.instances[1];

    bare.observe();

    expect(bareFake.observe).not.toHaveBeenCalled();
  });

  it('ignores a report with no entries', () => {
    observer.observe();
    fake.callback([]);

    expect(onResize).not.toHaveBeenCalled();
  });

  it('disconnects the observer on destroy()', () => {
    observer.destroy();

    expect(fake.disconnect).toHaveBeenCalledTimes(1);
  });
});
