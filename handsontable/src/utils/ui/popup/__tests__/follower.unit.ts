import EventManager from '../../../../eventManager';
import { createPopupFollower } from '../follower';
import type { PopupFollowerOptions } from '../follower';

/**
 * A stand-in for the grid the follower reads: its window, its document, its root element, and
 * whether it was destroyed. The follower reads these on every event, so a test can change them.
 *
 * @returns {object}
 */
function createGrid() {
  const rootElement = document.createElement('div');
  const inner = document.createElement('div');

  rootElement.appendChild(inner);
  document.body.appendChild(rootElement);

  return {
    rootWindow: window,
    rootDocument: document,
    rootElement: rootElement as HTMLElement | null,
    isDestroyed: false,
    inner,
  };
}

/**
 * A hook registrar like an owner's `addHook`, which keeps what it was given so a test can run it.
 *
 * @returns {object}
 */
function createHooks() {
  const registered: Array<{ name: string, callback: () => void }> = [];

  return {
    registered,
    addHook: jest.fn((name: string, callback: () => void) => {
      registered.push({ name, callback });
    }),
    run(name: string) {
      registered.filter(entry => entry.name === name).forEach(entry => entry.callback());
    },
  };
}

/**
 * Dispatches a `scroll` event on an element, the way a scrolled element does: it does not bubble,
 * so only a capture listener above it sees it.
 *
 * @param {EventTarget} target The scrolled element.
 */
function scroll(target: EventTarget) {
  target.dispatchEvent(new Event('scroll', { bubbles: false }));
}

describe('createPopupFollower', () => {
  let grid: ReturnType<typeof createGrid>;
  let eventManager: EventManager;
  let outside: HTMLElement;

  beforeEach(() => {
    grid = createGrid();
    eventManager = new EventManager({});
    outside = document.createElement('div');
    document.body.appendChild(outside);
  });

  afterEach(() => {
    eventManager.clear();
    document.body.innerHTML = '';
  });

  /**
   * Builds a follower over the test grid.
   *
   * @param {object} options The options to add.
   * @returns {object}
   */
  function follow(options: Partial<PopupFollowerOptions>) {
    return createPopupFollower({
      hot: grid,
      eventManager,
      frames: 'own',
      scrollInsideGrid: 'skip',
      ...options,
    });
  }

  describe('the grid\'s own scroll', () => {
    it('registers `afterScroll` through the owner\'s registrar once, at creation', () => {
      const hooks = createHooks();
      const onGridScroll = jest.fn();

      follow({ gridScroll: { addHook: hooks.addHook, onScroll: onGridScroll } });

      expect(hooks.addHook).toHaveBeenCalledTimes(1);
      expect(hooks.registered.map(entry => entry.name)).toEqual(['afterScroll']);

      hooks.run('afterScroll');

      expect(onGridScroll).toHaveBeenCalledTimes(1);
    });

    it('reaches the owner without start(), and after stop()', () => {
      const hooks = createHooks();
      const onGridScroll = jest.fn();
      const follower = follow({ gridScroll: { addHook: hooks.addHook, onScroll: onGridScroll } });

      hooks.run('afterScroll');
      follower.start();
      follower.stop();
      hooks.run('afterScroll');

      expect(onGridScroll).toHaveBeenCalledTimes(2);
    });

    it('calls nothing once the grid is destroyed', () => {
      const hooks = createHooks();
      const onGridScroll = jest.fn();

      follow({ gridScroll: { addHook: hooks.addHook, onScroll: onGridScroll } });
      grid.isDestroyed = true;
      hooks.run('afterScroll');

      expect(onGridScroll).not.toHaveBeenCalled();
    });
  });

  describe('a scroll outside the grid', () => {
    it('adds no listener before start()', () => {
      const onScroll = jest.fn();

      follow({ onScroll });
      scroll(outside);

      expect(onScroll).not.toHaveBeenCalled();
    });

    it('reaches the owner with the event, through a capture listener on the document', () => {
      const onScroll = jest.fn();
      const follower = follow({ onScroll });

      follower.start();
      scroll(outside);

      expect(onScroll).toHaveBeenCalledTimes(1);
      expect(onScroll.mock.calls[0][0].target).toBe(outside);
      expect(follower.isStarted()).toBe(true);
    });

    it('listens in the capture phase and passively', () => {
      const spy = jest.spyOn(document, 'addEventListener');

      follow({ onScroll: jest.fn() }).start();

      expect(spy).toHaveBeenCalledWith('scroll', expect.any(Function), { capture: true, passive: true });

      spy.mockRestore();
    });

    it('skips a scroll inside the grid, which the grid\'s own scroll reports', () => {
      const onScroll = jest.fn();

      follow({ onScroll, scrollInsideGrid: 'skip' }).start();
      scroll(grid.rootElement!);
      scroll(grid.inner);

      expect(onScroll).not.toHaveBeenCalled();
    });

    it('reports a scroll inside the grid to an owner that asks for it', () => {
      const onScroll = jest.fn();

      follow({ onScroll, scrollInsideGrid: 'report' }).start();
      scroll(grid.inner);

      expect(onScroll).toHaveBeenCalledTimes(1);
      expect(onScroll.mock.calls[0][0].target).toBe(grid.inner);
    });

    it('reports a scroll of the document itself, whose target is not an element', () => {
      const onScroll = jest.fn();

      follow({ onScroll }).start();
      scroll(document);

      expect(onScroll).toHaveBeenCalledTimes(1);
    });

    it('calls nothing once the grid is destroyed or has no root element', () => {
      const onScroll = jest.fn();

      follow({ onScroll }).start();
      grid.isDestroyed = true;
      scroll(outside);
      grid.isDestroyed = false;
      grid.rootElement = null;
      scroll(outside);

      expect(onScroll).not.toHaveBeenCalled();
    });

    it('adds its listeners once however often start() runs', () => {
      const onScroll = jest.fn();
      const follower = follow({ onScroll, onResize: jest.fn() });

      follower.start();
      follower.start();
      scroll(outside);

      expect(onScroll).toHaveBeenCalledTimes(1);
      expect(eventManager.context!.eventListeners).toHaveLength(2);
    });

    it('releases its listeners on stop(), and adds them again on the next start()', () => {
      const onScroll = jest.fn();
      const follower = follow({ onScroll, onResize: jest.fn() });

      follower.start();
      follower.stop();
      scroll(outside);

      expect(onScroll).not.toHaveBeenCalled();
      expect(eventManager.context!.eventListeners).toHaveLength(0);
      expect(follower.isStarted()).toBe(false);

      follower.start();
      scroll(outside);

      expect(onScroll).toHaveBeenCalledTimes(1);
    });
  });

  describe('frames', () => {
    let iframe: HTMLIFrameElement;
    let frameGrid: ReturnType<typeof createGrid>;

    beforeEach(() => {
      iframe = document.createElement('iframe');
      document.body.appendChild(iframe);

      const frameWindow = iframe.contentWindow!;
      const frameDocument = frameWindow.document;
      const rootElement = frameDocument.createElement('div');

      frameDocument.body.appendChild(rootElement);
      frameGrid = {
        rootWindow: frameWindow as Window & typeof globalThis,
        rootDocument: frameDocument,
        rootElement,
        isDestroyed: false,
        inner: rootElement,
      };
    });

    it('listens on the grid\'s own document only with `own`', () => {
      const onScroll = jest.fn();

      createPopupFollower({
        hot: frameGrid, eventManager, frames: 'own', scrollInsideGrid: 'skip', onScroll,
      }).start();
      scroll(outside);

      expect(onScroll).not.toHaveBeenCalled();

      scroll(frameGrid.rootDocument.body);

      expect(onScroll).toHaveBeenCalledTimes(1);
    });

    it('skips a scroll inside a grid built in another frame, whose nodes come from another realm', () => {
      const onScroll = jest.fn();
      const inner = frameGrid.rootDocument.createElement('div');

      frameGrid.rootElement!.appendChild(inner);
      createPopupFollower({
        hot: frameGrid, eventManager, frames: 'own', scrollInsideGrid: 'skip', onScroll,
      }).start();
      scroll(inner);

      expect(inner).not.toBeInstanceOf(Node);
      expect(onScroll).not.toHaveBeenCalled();
    });

    it('listens on the document of every parent frame too with `ancestors`', () => {
      const onScroll = jest.fn();

      createPopupFollower({
        hot: frameGrid, eventManager, frames: 'ancestors', scrollInsideGrid: 'report', onScroll,
      }).start();
      scroll(outside);
      scroll(frameGrid.rootDocument.body);

      expect(onScroll).toHaveBeenCalledTimes(2);
      expect(onScroll.mock.calls[0][0].target).toBe(outside);
    });
  });

  describe('a resize', () => {
    it('reaches the owner through the grid\'s window, between start() and stop()', () => {
      const onResize = jest.fn();
      const follower = follow({ onResize });

      window.dispatchEvent(new Event('resize'));
      follower.start();
      window.dispatchEvent(new Event('resize'));
      follower.stop();
      window.dispatchEvent(new Event('resize'));

      expect(onResize).toHaveBeenCalledTimes(1);
    });

    it('listens passively and adds no listener for an owner without `onResize`', () => {
      const spy = jest.spyOn(window, 'addEventListener');

      follow({ onScroll: jest.fn() }).start();

      expect(spy).not.toHaveBeenCalledWith('resize', expect.any(Function), expect.anything());

      follow({ onResize: jest.fn() }).start();

      expect(spy).toHaveBeenCalledWith('resize', expect.any(Function), { passive: true });

      spy.mockRestore();
    });

    it('calls nothing once the grid is destroyed', () => {
      const onResize = jest.fn();

      follow({ onResize }).start();
      grid.isDestroyed = true;
      window.dispatchEvent(new Event('resize'));

      expect(onResize).not.toHaveBeenCalled();
    });
  });
  describe('a move of the anchor', () => {
    interface FakeObserver {
      callback: IntersectionObserverCallback;
      options: IntersectionObserverInit;
      target: Element | null;
      disconnect: jest.Mock;
    }

    const instances: FakeObserver[] = [];
    const original = window.IntersectionObserver;
    let anchor: HTMLElement;

    /**
     * Gives the anchor a box, since jsdom lays nothing out.
     *
     * @param {object} box The box in viewport coordinates.
     */
    function place(box: { top: number, left: number, width: number, height: number }) {
      anchor.getBoundingClientRect = () => ({
        ...box, right: box.left + box.width, bottom: box.top + box.height, x: box.left, y: box.top,
      } as DOMRect);
    }

    /**
     * Delivers one entry to the latest observer, the way the browser does.
     *
     * @param {number} intersectionRatio The ratio the entry reports.
     */
    function deliver(intersectionRatio: number) {
      const latest = instances[instances.length - 1];

      latest.callback([{ intersectionRatio } as IntersectionObserverEntry], latest as unknown as IntersectionObserver);
    }

    beforeEach(() => {
      instances.length = 0;
      Object.defineProperty(document.documentElement, 'clientWidth', { configurable: true, value: 1000 });
      Object.defineProperty(document.documentElement, 'clientHeight', { configurable: true, value: 700 });
      window.IntersectionObserver = class {
        entry: FakeObserver;

        constructor(callback: IntersectionObserverCallback, options: IntersectionObserverInit) {
          this.entry = { callback, options, target: null, disconnect: jest.fn() };
          instances.push(this.entry);
        }

        observe(target: Element) {
          this.entry.target = target;
        }

        disconnect() {
          this.entry.disconnect();
        }
      } as unknown as typeof IntersectionObserver;
      anchor = document.createElement('div');
      document.body.appendChild(anchor);
      place({ top: 100, left: 50, width: 200, height: 40 });
    });

    afterEach(() => {
      window.IntersectionObserver = original;
      delete (document.documentElement as { clientWidth?: number }).clientWidth;
      delete (document.documentElement as { clientHeight?: number }).clientHeight;
    });

    it('arms an observer on the anchor at start(), with a root margin that shrinks the root to its box', () => {
      follow({ onAnchorMove: { anchor: () => anchor, onMove: jest.fn() } }).start();

      expect(instances).toHaveLength(1);
      expect(instances[0].target).toBe(anchor);
      expect(instances[0].options.root).toBe(document);
      // Insets of the box from the top, right, bottom and left edge of the 1000 by 700 root, negated.
      expect(instances[0].options.rootMargin).toBe('-100px -750px -560px -50px');
      expect(instances[0].options.threshold).toBe(1);
    });

    it('disconnects at stop(), and arms nothing before start()', () => {
      const follower = follow({ onAnchorMove: { anchor: () => anchor, onMove: jest.fn() } });

      follower.watchAnchor();

      expect(instances).toHaveLength(0);

      follower.start();
      follower.stop();

      expect(instances[0].disconnect).toHaveBeenCalledTimes(1);

      follower.watchAnchor();

      expect(instances).toHaveLength(1);
    });

    it('takes the first entry as the anchor\'s place, never as a move', () => {
      const onMove = jest.fn();

      follow({ onAnchorMove: { anchor: () => anchor, onMove } }).start();
      deliver(1);

      expect(onMove).not.toHaveBeenCalled();
    });

    it('counts the first entry as a move when the anchor moved or left the document before it arrived', () => {
      const onMove = jest.fn();

      follow({ onAnchorMove: { anchor: () => anchor, onMove } }).start();
      place({ top: 300, left: 50, width: 200, height: 40 });
      deliver(1);

      expect(onMove).toHaveBeenCalledTimes(1);

      place({ top: 0, left: 0, width: 0, height: 0 });
      deliver(0);

      expect(onMove).toHaveBeenCalledTimes(2);
    });

    it('runs onMove once for each move, and arms the observer again at the new box', () => {
      const onMove = jest.fn();

      follow({ onAnchorMove: { anchor: () => anchor, onMove } }).start();
      deliver(1);
      place({ top: 200, left: 50, width: 200, height: 40 });
      deliver(0.5);

      expect(onMove).toHaveBeenCalledTimes(1);
      expect(instances).toHaveLength(2);
      expect(instances[0].disconnect).toHaveBeenCalledTimes(1);
      expect(instances[1].options.rootMargin).toBe('-200px -750px -460px -50px');
    });

    it('arms on the ratio of an anchor the viewport clips, and fires when that ratio changes', () => {
      const onMove = jest.fn();

      follow({ onAnchorMove: { anchor: () => anchor, onMove } }).start();
      deliver(0.6);

      expect(onMove).not.toHaveBeenCalled();
      expect(instances).toHaveLength(2);
      expect(instances[1].options.threshold).toBe(0.6);

      // The new observer reports where the anchor is first, as every observer does.
      deliver(0.6);

      expect(onMove).not.toHaveBeenCalled();

      deliver(0.3);

      expect(onMove).toHaveBeenCalledTimes(1);
    });

    it('arms nothing for a missing anchor or one with no box, and watchAnchor() arms it when it appears', () => {
      let current: HTMLElement | null = null;
      const follower = follow({ onAnchorMove: { anchor: () => current, onMove: jest.fn() } });

      follower.start();

      expect(instances).toHaveLength(0);

      place({ top: 0, left: 0, width: 0, height: 0 });
      current = anchor;
      follower.watchAnchor();

      expect(instances).toHaveLength(0);

      place({ top: 100, left: 50, width: 200, height: 40 });
      follower.watchAnchor();

      expect(instances).toHaveLength(1);
    });

    it('calls nothing once the grid is destroyed, and arms no new observer', () => {
      const onMove = jest.fn();

      follow({ onAnchorMove: { anchor: () => anchor, onMove } }).start();
      deliver(1);
      grid.isDestroyed = true;
      deliver(0.5);

      expect(onMove).not.toHaveBeenCalled();
      expect(instances).toHaveLength(1);
    });

    it('does nothing where IntersectionObserver is missing', () => {
      delete (window as { IntersectionObserver?: unknown }).IntersectionObserver;

      expect(() => follow({ onAnchorMove: { anchor: () => anchor, onMove: jest.fn() } }).start()).not.toThrow();
      expect(instances).toHaveLength(0);
    });
  });
});
