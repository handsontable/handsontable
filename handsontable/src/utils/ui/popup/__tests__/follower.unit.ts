import EventManager from '../../../../eventManager';
import { createPopupFollower, decideCellPopupScroll } from '../follower';
import type { CellPopupOpener, PopupFollowerHost, PopupFollowerOptions } from '../follower';

/**
 * The grid the follower reads, as a test holds it: the follower's host plus an element inside it.
 */
interface TestGrid extends PopupFollowerHost {
  inner: HTMLElement;
}

/**
 * A stand-in for the grid the follower reads: its window, its document, its root element, and
 * whether it was destroyed. The follower reads these on every event, so a test can change them.
 *
 * @returns {TestGrid}
 */
function createGrid(): TestGrid {
  const rootElement = document.createElement('div');
  const inner = document.createElement('div');

  rootElement.appendChild(inner);
  document.body.appendChild(rootElement);

  return {
    rootWindow: window,
    rootDocument: document,
    rootElement,
    isDestroyed: false,
    inner,
  };
}

/**
 * A box as `getBoundingClientRect()` returns it, since jsdom lays nothing out.
 *
 * @param {object} box The box in viewport coordinates.
 * @param {number} box.top The top edge.
 * @param {number} box.left The left edge.
 * @param {number} box.width The width.
 * @param {number} box.height The height.
 * @returns {DOMRect}
 */
function createRect(box: { top: number, left: number, width: number, height: number }): DOMRect {
  return {
    ...box,
    right: box.left + box.width,
    bottom: box.top + box.height,
    x: box.left,
    y: box.top,
    toJSON: () => ({}),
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
  let grid: TestGrid;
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
    let frameGrid: TestGrid;

    beforeEach(() => {
      iframe = document.createElement('iframe');
      document.body.appendChild(iframe);

      const frameWindow = iframe.contentWindow!;
      const frameDocument = frameWindow.document;
      const rootElement = frameDocument.createElement('div');

      frameDocument.body.appendChild(rootElement);
      frameGrid = {
        rootWindow: frameWindow,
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

  describe('shadow roots', () => {
    /**
     * Moves the test grid into a shadow root, under a scrolling element in that root.
     *
     * @param {Node} parent The node the shadow host goes into.
     * @returns {object} The shadow root and the scrolling element.
     */
    function moveGridIntoShadowRoot(parent: Node) {
      const host = document.createElement('div');
      const shadowRoot = host.attachShadow({ mode: 'open' });
      const scroller = document.createElement('div');

      parent.appendChild(host);
      shadowRoot.appendChild(scroller);
      scroller.appendChild(grid.rootElement!);

      return { shadowRoot, scroller };
    }

    /**
     * An owner's scroll callback that keeps each event's target. The browser resets the target of an event
     * dispatched in a shadow tree once the dispatch ends, so it is read inside the callback.
     *
     * @returns {object} The callback and the targets it received.
     */
    function recordTargets() {
      const targets: Array<EventTarget | null> = [];

      return { targets, onScroll: jest.fn((event: Event) => targets.push(event.target)) };
    }

    it('hears a scroll of an element in the shadow root that holds the grid', () => {
      const { targets, onScroll } = recordTargets();
      const { scroller } = moveGridIntoShadowRoot(document.body);

      follow({ onScroll }).start();
      scroll(scroller);

      expect(targets).toEqual([scroller]);
    });

    it('hears a scroll in every shadow root around the grid, each once', () => {
      const { targets, onScroll } = recordTargets();
      const outer = moveGridIntoShadowRoot(document.body);
      const inner = moveGridIntoShadowRoot(outer.scroller);

      follow({ onScroll }).start();
      scroll(outer.scroller);
      scroll(inner.scroller);
      scroll(outside);

      expect(targets).toEqual([outer.scroller, inner.scroller, outside]);
    });

    it('hears a scroll of a component\'s own scroller that the grid is slotted into', () => {
      const { targets, onScroll } = recordTargets();
      const component = document.createElement('div');
      const shadowRoot = component.attachShadow({ mode: 'open' });
      const scroller = document.createElement('div');

      document.body.appendChild(component);
      shadowRoot.appendChild(scroller);
      scroller.appendChild(document.createElement('slot'));
      // The grid stays in the document and is shown in the component's slot.
      component.appendChild(grid.rootElement!);

      follow({ onScroll }).start();
      scroll(scroller);

      expect(grid.rootElement!.getRootNode()).toBe(document);
      expect(targets).toEqual([scroller]);
    });

    it('runs the callback once for a scroll that reaches the document and a shadow root', () => {
      const { targets, onScroll } = recordTargets();
      const component = document.createElement('div');
      const shadowRoot = component.attachShadow({ mode: 'open' });
      const slotted = document.createElement('div');

      document.body.appendChild(component);
      shadowRoot.appendChild(document.createElement('div')).appendChild(document.createElement('slot'));
      // A scroller in the document, shown in the component's slot, holds the grid: its scroll passes the
      // slot's shadow root on the way to the document, and both have a listener.
      component.appendChild(slotted);
      slotted.appendChild(grid.rootElement!);

      follow({ onScroll }).start();
      scroll(slotted);

      expect(targets).toEqual([slotted]);
    });

    it('hears a scroll in a closed shadow root that holds the grid', () => {
      const { targets, onScroll } = recordTargets();
      const host = document.createElement('div');
      const shadowRoot = host.attachShadow({ mode: 'closed' });
      const scroller = document.createElement('div');

      document.body.appendChild(host);
      shadowRoot.appendChild(scroller);
      scroller.appendChild(grid.rootElement!);

      follow({ onScroll }).start();
      scroll(scroller);

      expect(targets).toEqual([scroller]);
    });

    it('still skips a scroll inside the grid, with `skip`', () => {
      const onScroll = jest.fn();

      moveGridIntoShadowRoot(document.body);
      follow({ onScroll, scrollInsideGrid: 'skip' }).start();
      scroll(grid.inner);

      expect(onScroll).not.toHaveBeenCalled();
    });

    it('releases the shadow root listeners on stop()', () => {
      const onScroll = jest.fn();
      const { scroller } = moveGridIntoShadowRoot(document.body);
      const follower = follow({ onScroll });

      follower.start();
      scroll(scroller);
      follower.stop();
      scroll(scroller);

      expect(onScroll).toHaveBeenCalledTimes(1);
      expect(eventManager.context!.eventListeners).toHaveLength(0);
    });

    it('hears a scroll in a shadow root around the frame of a grid with `ancestors`, and not with `own`', () => {
      const iframe = document.createElement('iframe');
      const host = document.createElement('div');
      const shadowRoot = host.attachShadow({ mode: 'open' });
      const scroller = document.createElement('div');

      document.body.appendChild(host);
      shadowRoot.appendChild(scroller);
      scroller.appendChild(iframe);

      // jsdom loads no frame inside a shadow root, so the grid's window is a stand-in that names this
      // window as its parent and the frame in the shadow root as its element, as a loaded frame does.
      const frameDocument = document.implementation.createHTMLDocument();
      const rootElement = frameDocument.createElement('div');

      frameDocument.body.appendChild(rootElement);

      const frameWindow = { document: frameDocument, frameElement: iframe, parent: window } as unknown as Window;
      const frameGrid = {
        rootWindow: frameWindow,
        rootDocument: frameDocument,
        rootElement,
        isDestroyed: false,
      };
      const onScrollOwn = jest.fn();
      const ancestors = recordTargets();

      createPopupFollower({
        hot: frameGrid, eventManager, frames: 'own', scrollInsideGrid: 'report', onScroll: onScrollOwn,
      }).start();
      createPopupFollower({
        hot: frameGrid, eventManager, frames: 'ancestors', scrollInsideGrid: 'report', onScroll: ancestors.onScroll,
      }).start();
      scroll(scroller);

      expect(onScrollOwn).not.toHaveBeenCalled();
      expect(ancestors.targets).toEqual([scroller]);
    });

    it('hears a scroll in a shadow root around each frame of a grid two frames down, with `ancestors`', () => {
      /**
       * Puts an `<iframe>` element under a scroller in a shadow root of the given document.
       *
       * @param {Document} doc The document the frame sits in.
       * @returns {object} The frame element and the scroller.
       */
      const frameInShadowRoot = (doc: Document) => {
        const host = doc.createElement('div');
        const scroller = doc.createElement('div');
        const iframe = doc.createElement('iframe');

        doc.body.appendChild(host);
        host.attachShadow({ mode: 'open' }).appendChild(scroller);
        scroller.appendChild(iframe);

        return { iframe, scroller };
      };
      // jsdom loads no frame inside a shadow root, so both frame windows are stand-ins that name their
      // parent window and their `<iframe>` element, as loaded frames do.
      const middleDocument = document.implementation.createHTMLDocument();
      const gridDocument = document.implementation.createHTMLDocument();
      const top = frameInShadowRoot(document);
      const middle = frameInShadowRoot(middleDocument);
      const middleWindow = { document: middleDocument, frameElement: top.iframe, parent: window };
      const gridWindow = { document: gridDocument, frameElement: middle.iframe, parent: middleWindow };
      const rootElement = gridDocument.body.appendChild(gridDocument.createElement('div'));
      const { targets, onScroll } = recordTargets();

      createPopupFollower({
        hot: {
          rootWindow: gridWindow as unknown as Window,
          rootDocument: gridDocument,
          rootElement,
          isDestroyed: false,
        },
        eventManager,
        frames: 'ancestors',
        scrollInsideGrid: 'report',
        onScroll,
      }).start();
      scroll(middle.scroller);
      scroll(top.scroller);

      expect(targets).toEqual([middle.scroller, top.scroller]);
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
    type Box = { top: number, left: number, width: number, height: number };

    /**
     * An observer that records what it was given, and lets a test deliver the entries by hand.
     */
    class FakeObserver implements IntersectionObserver {
      static instances: FakeObserver[] = [];

      readonly root: Document | null;

      readonly rootMargin: string;

      readonly scrollMargin = '';

      readonly thresholds: ReadonlyArray<number>;

      target: Element | null = null;

      readonly disconnect = jest.fn();

      constructor(readonly callback: IntersectionObserverCallback, readonly options: IntersectionObserverInit = {}) {
        this.root = options.root instanceof Document ? options.root : null;
        this.rootMargin = options.rootMargin ?? '';
        this.thresholds = Array.isArray(options.threshold) ? options.threshold : [options.threshold ?? 0];
        FakeObserver.instances.push(this);
      }

      observe(target: Element) {
        this.target = target;
      }

      unobserve() {}

      takeRecords() {
        return [];
      }
    }

    const original = window.IntersectionObserver;
    let anchor: HTMLElement;

    /**
     * Gives the anchor a box, since jsdom lays nothing out.
     *
     * @param {object} box The box in viewport coordinates.
     */
    function place(box: Box) {
      anchor.getBoundingClientRect = () => createRect(box);
    }

    /**
     * Moves the window's scroll offset, the way a scroll of the page does.
     *
     * @param {number} scrollY The new vertical offset.
     */
    function scrollWindowTo(scrollY: number) {
      Object.defineProperty(window, 'scrollY', { configurable: true, value: scrollY });
    }

    /**
     * Delivers one entry to the latest observer, the way the browser does.
     *
     * @param {number} intersectionRatio The ratio the entry reports.
     * @param {object} [visible] The part of the anchor that is visible, for a clipped one.
     * @param {FakeObserver} [latest] The observer to deliver to, the latest one by default.
     * @param {object} [rootBounds] The rectangle the entry reports for the root, margin applied.
     */
    function deliver(intersectionRatio: number, visible?: Box,
                     latest = FakeObserver.instances[FakeObserver.instances.length - 1], rootBounds?: Box) {
      const box = visible ?? { top: 100, left: 50, width: 200, height: 40 };

      latest.callback([{
        intersectionRatio,
        isIntersecting: intersectionRatio > 0,
        time: 0,
        target: anchor,
        rootBounds: rootBounds ? createRect(rootBounds) : null,
        boundingClientRect: anchor.getBoundingClientRect(),
        intersectionRect: createRect(box),
      }], latest);
    }

    beforeEach(() => {
      FakeObserver.instances = [];
      Object.defineProperty(document.documentElement, 'clientWidth', { configurable: true, value: 1000 });
      Object.defineProperty(document.documentElement, 'clientHeight', { configurable: true, value: 700 });
      window.IntersectionObserver = FakeObserver;
      scrollWindowTo(0);
      anchor = document.createElement('div');
      document.body.appendChild(anchor);
      place({ top: 100, left: 50, width: 200, height: 40 });
    });

    afterEach(() => {
      window.IntersectionObserver = original;
      Reflect.deleteProperty(document.documentElement, 'clientWidth');
      Reflect.deleteProperty(document.documentElement, 'clientHeight');
      scrollWindowTo(0);
    });

    it('arms an observer on the anchor at start(), with a root margin that shrinks the root to its box', () => {
      follow({ onAnchorMove: { anchor: () => anchor, onMove: jest.fn() } }).start();

      expect(FakeObserver.instances).toHaveLength(1);
      expect(FakeObserver.instances[0].target).toBe(anchor);
      expect(FakeObserver.instances[0].options.root).toBe(document);
      // Insets of the box from the top, right, bottom and left edge of the 1000 by 700 root, negated.
      expect(FakeObserver.instances[0].rootMargin).toBe('-100px -750px -560px -50px');
      expect(FakeObserver.instances[0].thresholds).toEqual([1]);
    });

    it('counts the insets from the box a fixed element is laid out in, so a gutter at the left edge counts once', () => {
      // A reserved gutter: the root's rectangle spans 15 to 985, not 0 to `clientWidth` (1000).
      const probeRect = createRect({ top: 0, left: 15, width: 970, height: 0 });
      const spy = jest.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockReturnValue(probeRect);

      try {
        place({ top: 100, left: 65, width: 200, height: 40 });
        follow({ onAnchorMove: { anchor: () => anchor, onMove: jest.fn() } }).start();

        // The anchor sits 50px from the root's left edge (65 - 15) and 720px from its right edge (985 - 265).
        expect(FakeObserver.instances[0].rootMargin).toBe('-100px -720px -560px -50px');
      } finally {
        spy.mockRestore();
      }
    });

    it('does not count the part of a transformed root element that lies past the viewport', () => {
      // A transformed root element is the containing block of the probe: its rectangle starts 20px in
      // and spans 1000px, so it ends at 1020, past the 1000px the observer's root covers.
      const probeRect = createRect({ top: 0, left: 20, width: 1000, height: 0 });
      const spy = jest.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockReturnValue(probeRect);

      try {
        place({ top: 100, left: 65, width: 200, height: 40 });
        follow({ onAnchorMove: { anchor: () => anchor, onMove: jest.fn() } }).start();

        // The right edge of the root is 1000, not 1020: 735 from the anchor's right edge (1000 - 265), where the
        // box alone would read 755, and a root the anchor never fits inside.
        expect(FakeObserver.instances[0].rootMargin).toBe('-100px -735px -560px -45px');
      } finally {
        spy.mockRestore();
      }
    });

    it('arms again from the root the entry reports, with no measurement of the page', () => {
      // The root spans 15 to 985: what the entry's `rootBounds` says once the margin of the first arming is
      // taken off. Measured from the root element, the page would read 0 to 1000.
      const onMove = jest.fn();

      follow({ onAnchorMove: { anchor: () => anchor, onMove } }).start();
      place({ top: 130, left: 50, width: 200, height: 40 });
      deliver(0.5, undefined, undefined, { top: 100, left: 65, width: 170, height: 40 });

      expect(onMove).toHaveBeenCalledTimes(1);
      expect(FakeObserver.instances).toHaveLength(2);
      // 130 from the top, 735 from the right edge (985 - 250), 530 from the bottom (700 - 170), 35 from the left (50 - 15).
      expect(FakeObserver.instances[1].rootMargin).toBe('-130px -735px -530px -35px');
    });

    it('measures the root again when the entry carries none', () => {
      const onMove = jest.fn();

      follow({ onAnchorMove: { anchor: () => anchor, onMove } }).start();
      place({ top: 130, left: 50, width: 200, height: 40 });
      deliver(0.5);

      // The page's own 1000 by 700 root, with no `rootBounds` to read.
      expect(FakeObserver.instances[1].rootMargin).toBe('-130px -750px -530px -50px');
    });

    it('disconnects at stop(), and arms nothing before start()', () => {
      const follower = follow({ onAnchorMove: { anchor: () => anchor, onMove: jest.fn() } });

      follower.watchAnchor();

      expect(FakeObserver.instances).toHaveLength(0);

      follower.start();
      follower.stop();

      expect(FakeObserver.instances[0].disconnect).toHaveBeenCalledTimes(1);

      follower.watchAnchor();

      expect(FakeObserver.instances).toHaveLength(1);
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
      expect(FakeObserver.instances).toHaveLength(2);
      expect(FakeObserver.instances[0].disconnect).toHaveBeenCalledTimes(1);
      expect(FakeObserver.instances[1].rootMargin).toBe('-200px -750px -460px -50px');
    });

    describe('a scroll of the window', () => {
      it('is not a move when the anchor stays where it was on the page, and the observer is armed again quietly', () => {
        const onMove = jest.fn();

        follow({ onAnchorMove: { anchor: () => anchor, onMove } }).start();
        deliver(1);
        // The page scrolled 30px down: the anchor is 30px higher in the viewport and not on the page.
        scrollWindowTo(30);
        place({ top: 70, left: 50, width: 200, height: 40 });
        deliver(0.5);

        expect(onMove).not.toHaveBeenCalled();
        expect(FakeObserver.instances).toHaveLength(2);
        expect(FakeObserver.instances[0].disconnect).toHaveBeenCalledTimes(1);
        expect(FakeObserver.instances[1].rootMargin).toBe('-70px -750px -590px -50px');
      });

      it('is not a move for the first entry either, when the page scrolled before it arrived', () => {
        const onMove = jest.fn();

        follow({ onAnchorMove: { anchor: () => anchor, onMove } }).start();
        scrollWindowTo(30);
        place({ top: 70, left: 50, width: 200, height: 40 });
        // What the browser reports then: the overlap with the root armed at the old box, 10px of the 40.
        deliver(0.25, { top: 100, left: 50, width: 200, height: 10 });

        expect(onMove).not.toHaveBeenCalled();
        // Armed again at the box the anchor has now, never on the stale strip.
        expect(FakeObserver.instances).toHaveLength(2);
        expect(FakeObserver.instances[1].rootMargin).toBe('-70px -750px -590px -50px');
        expect(FakeObserver.instances[1].thresholds).toEqual([1]);
      });

      it('keeps following through a scroll that lasts several frames', () => {
        const onMove = jest.fn();

        follow({ onAnchorMove: { anchor: () => anchor, onMove } }).start();
        deliver(1);
        // Two frames of one scroll: each entry finds the anchor further up than the box it was armed at.
        scrollWindowTo(30);
        place({ top: 70, left: 50, width: 200, height: 40 });
        deliver(0.25, { top: 100, left: 50, width: 200, height: 10 });
        scrollWindowTo(80);
        place({ top: 20, left: 50, width: 200, height: 40 });
        deliver(0, { top: 0, left: 0, width: 0, height: 0 });

        expect(onMove).not.toHaveBeenCalled();
        expect(FakeObserver.instances).toHaveLength(3);
        expect(FakeObserver.instances[2].rootMargin).toBe('-20px -750px -640px -50px');

        // The scroll stopped; content inserted above the grid moves it 100px down the page.
        place({ top: 120, left: 50, width: 200, height: 40 });
        deliver(0.5);

        expect(onMove).toHaveBeenCalledTimes(1);
      });

      it('is a move when the anchor also moved on the page', () => {
        const onMove = jest.fn();

        follow({ onAnchorMove: { anchor: () => anchor, onMove } }).start();
        deliver(1);
        scrollWindowTo(30);
        place({ top: 170, left: 50, width: 200, height: 40 });
        deliver(0.5);

        expect(onMove).toHaveBeenCalledTimes(1);
      });

      it('is a move when the browser kept the anchor in place by shifting the scroll offset (scroll anchoring)', () => {
        const onMove = jest.fn();

        follow({ onAnchorMove: { anchor: () => anchor, onMove } }).start();
        deliver(1);
        // 40px of content appeared above the anchor, and the browser scrolled 40px down to hide it: the
        // anchor is where it was in the viewport, so the observer sees nothing and only `scroll` reports it.
        scrollWindowTo(40);
        scroll(document);

        expect(onMove).toHaveBeenCalledTimes(1);
        expect(FakeObserver.instances).toHaveLength(2);
        expect(FakeObserver.instances[0].disconnect).toHaveBeenCalledTimes(1);
      });

      it('reaches nothing when the scroll left the anchor where it was on the page', () => {
        const onMove = jest.fn();

        follow({ onAnchorMove: { anchor: () => anchor, onMove } }).start();
        deliver(1);
        scrollWindowTo(30);
        place({ top: 70, left: 50, width: 200, height: 40 });
        scroll(document);

        expect(onMove).not.toHaveBeenCalled();
        expect(FakeObserver.instances).toHaveLength(1);
      });

      it('is looked at for an owner that follows nothing else, and only for a scroll of the page', () => {
        const onMove = jest.fn();

        follow({ onAnchorMove: { anchor: () => anchor, onMove } }).start();
        deliver(1);
        scrollWindowTo(40);
        scroll(outside);

        expect(onMove).not.toHaveBeenCalled();

        scroll(document);

        expect(onMove).toHaveBeenCalledTimes(1);
      });

      it('still reaches the owner\'s own scroll callback', () => {
        const onScroll = jest.fn();

        follow({ onScroll, onAnchorMove: { anchor: () => anchor, onMove: jest.fn() } }).start();
        deliver(1);
        scrollWindowTo(40);
        scroll(document);

        expect(onScroll).toHaveBeenCalledTimes(1);
      });
    });

    describe('an anchor that something clips', () => {
      it('arms on the ratio it has, and fires when that ratio changes', () => {
        const onMove = jest.fn();

        follow({ onAnchorMove: { anchor: () => anchor, onMove } }).start();
        deliver(0.6);

        expect(onMove).not.toHaveBeenCalled();
        expect(FakeObserver.instances).toHaveLength(2);
        expect(FakeObserver.instances[1].thresholds).toEqual([0.6]);

        // The new observer reports where the anchor is first, as every observer does.
        deliver(0.6);

        expect(onMove).not.toHaveBeenCalled();

        place({ top: 100, left: 150, width: 200, height: 40 });
        deliver(0.3);

        expect(onMove).toHaveBeenCalledTimes(1);
      });

      it('shrinks the root to the part that is visible, so a move of a pixel leaves it', () => {
        follow({ onAnchorMove: { anchor: () => anchor, onMove: jest.fn() } }).start();
        deliver(0.6, { top: 100, left: 50, width: 120, height: 40 });

        // The anchor is 200 wide and its ancestor shows 120 of it: the root is the 120 by 40 that is shown.
        expect(FakeObserver.instances[1].rootMargin).toBe('-100px -830px -560px -50px');
        expect(FakeObserver.instances[1].thresholds).toEqual([0.6]);
      });
    });

    it('adds up moves too small to see one by one, and calls onMove once they reach a pixel', () => {
      const onMove = jest.fn();

      follow({ onAnchorMove: { anchor: () => anchor, onMove } }).start();
      deliver(1);
      // A sibling above the grid grows 0.6px a frame: each entry sees the anchor 0.6px further down.
      place({ top: 100.6, left: 50, width: 200, height: 40 });
      deliver(0.99);

      expect(onMove).not.toHaveBeenCalled();

      place({ top: 101.2, left: 50, width: 200, height: 40 });
      deliver(0.99);

      expect(onMove).toHaveBeenCalledTimes(1);
    });

    it('ignores an entry of an observer that was replaced', () => {
      const onMove = jest.fn();
      const follower = follow({ onAnchorMove: { anchor: () => anchor, onMove } });

      follower.start();

      const first = FakeObserver.instances[0];

      follower.watchAnchor();
      place({ top: 300, left: 50, width: 200, height: 40 });
      deliver(0.5, undefined, first);

      expect(onMove).not.toHaveBeenCalled();
      expect(FakeObserver.instances).toHaveLength(2);
      expect(FakeObserver.instances[1].disconnect).not.toHaveBeenCalled();
    });

    it('arms nothing for a missing anchor or one with no box, and watchAnchor() arms it when it appears', () => {
      let current: HTMLElement | null = null;
      const follower = follow({ onAnchorMove: { anchor: () => current, onMove: jest.fn() } });

      follower.start();

      expect(FakeObserver.instances).toHaveLength(0);

      place({ top: 0, left: 0, width: 0, height: 0 });
      current = anchor;
      follower.watchAnchor();

      expect(FakeObserver.instances).toHaveLength(0);

      place({ top: 100, left: 50, width: 200, height: 40 });
      follower.watchAnchor();

      expect(FakeObserver.instances).toHaveLength(1);
    });

    it('calls nothing once the grid is destroyed, arms no new observer, and disconnects the one it has', () => {
      const onMove = jest.fn();

      follow({ onAnchorMove: { anchor: () => anchor, onMove } }).start();
      deliver(1);
      grid.isDestroyed = true;
      deliver(0.5);

      expect(onMove).not.toHaveBeenCalled();
      expect(FakeObserver.instances).toHaveLength(1);
      expect(FakeObserver.instances[0].disconnect).toHaveBeenCalledTimes(1);
    });

    describe('a size change of the anchor', () => {
      /**
       * An observer that records what it watches, and lets a test deliver a notification by hand.
       */
      class FakeResizeObserver implements ResizeObserver {
        static instances: FakeResizeObserver[] = [];

        targets: Element[] = [];

        readonly disconnect = jest.fn();

        constructor(readonly callback: () => void) {
          FakeResizeObserver.instances.push(this);
        }

        observe(target: Element) {
          this.targets.push(target);
        }

        unobserve() {}
      }

      const originalResizeObserver = window.ResizeObserver;

      /**
       * Delivers a notification to a resize observer, the latest one by default.
       *
       * @param {FakeResizeObserver} [target] The observer to deliver to.
       */
      function notify(target = FakeResizeObserver.instances[FakeResizeObserver.instances.length - 1]) {
        target.callback();
      }

      beforeEach(() => {
        FakeResizeObserver.instances = [];
        window.ResizeObserver = FakeResizeObserver;
      });

      afterEach(() => {
        window.ResizeObserver = originalResizeObserver;
      });

      it('is watched with the anchor from start(), and released at stop()', () => {
        const follower = follow({ onAnchorMove: { anchor: () => anchor, onMove: jest.fn() } });

        follower.start();

        expect(FakeResizeObserver.instances).toHaveLength(1);
        expect(FakeResizeObserver.instances[0].targets).toEqual([anchor]);

        follower.stop();

        expect(FakeResizeObserver.instances[0].disconnect).toHaveBeenCalledTimes(1);
      });

      it('runs onMove when the anchor moved to a place inside its old box, and arms the intersection observer again', () => {
        const onMove = jest.fn();

        follow({ onAnchorMove: { anchor: () => anchor, onMove } }).start();
        // A sidebar opened on the left: the box narrowed from 200 to 100 and its left edge moved right. The new
        // box lies inside the old one, so the intersection observer delivers nothing.
        place({ top: 100, left: 150, width: 100, height: 40 });
        notify();

        expect(onMove).toHaveBeenCalledTimes(1);
        expect(FakeObserver.instances).toHaveLength(2);
        expect(FakeObserver.instances[0].disconnect).toHaveBeenCalledTimes(1);
        expect(FakeObserver.instances[1].rootMargin).toBe('-100px -750px -560px -150px');
      });

      it('keeps one resize observer through every arming, and builds another only for another anchor', () => {
        const other = document.createElement('div');
        let current: HTMLElement = anchor;
        const follower = follow({ onAnchorMove: { anchor: () => current, onMove: jest.fn() } });

        other.getBoundingClientRect = () => createRect({ top: 300, left: 50, width: 200, height: 40 });
        document.body.appendChild(other);
        follower.start();
        // A move told by the resize observer, a window scroll the intersection observer reports, and a reopen.
        place({ top: 100, left: 150, width: 100, height: 40 });
        notify();
        scrollWindowTo(30);
        place({ top: 70, left: 150, width: 100, height: 40 });
        deliver(0.5);
        follower.watchAnchor();

        expect(FakeObserver.instances.length).toBeGreaterThan(3);
        expect(FakeResizeObserver.instances).toHaveLength(1);
        expect(FakeResizeObserver.instances[0].disconnect).not.toHaveBeenCalled();

        current = other;
        follower.watchAnchor();

        expect(FakeResizeObserver.instances).toHaveLength(2);
        expect(FakeResizeObserver.instances[0].disconnect).toHaveBeenCalledTimes(1);
        expect(FakeResizeObserver.instances[1].targets).toEqual([other]);
        other.remove();
      });

      it('arms against the root the last arming had, since a size change of the anchor does not change it', () => {
        follow({ onAnchorMove: { anchor: () => anchor, onMove: jest.fn() } }).start();
        place({ top: 130, left: 50, width: 200, height: 40 });
        deliver(0.5, undefined, undefined, { top: 100, left: 65, width: 170, height: 40 });
        // The root spans 15 to 985 from here on, and a narrowing of the anchor arms against it again.
        place({ top: 130, left: 150, width: 100, height: 40 });
        notify();

        expect(FakeObserver.instances[2].rootMargin).toBe('-130px -735px -530px -135px');
      });

      it('calls nothing for the first notification, or for a change that leaves the anchor where it was on the page', () => {
        const onMove = jest.fn();

        follow({ onAnchorMove: { anchor: () => anchor, onMove } }).start();
        notify();
        scrollWindowTo(30);
        place({ top: 70, left: 50, width: 200, height: 40 });
        notify();

        expect(onMove).not.toHaveBeenCalled();
        expect(FakeObserver.instances).toHaveLength(1);
      });

      it('calls nothing once the grid is destroyed, and releases what it watches', () => {
        const onMove = jest.fn();

        follow({ onAnchorMove: { anchor: () => anchor, onMove } }).start();
        grid.isDestroyed = true;
        place({ top: 100, left: 150, width: 100, height: 40 });
        notify();

        expect(onMove).not.toHaveBeenCalled();
        expect(FakeResizeObserver.instances).toHaveLength(1);
        expect(FakeResizeObserver.instances[0].disconnect).toHaveBeenCalledTimes(1);
        expect(FakeObserver.instances[0].disconnect).toHaveBeenCalledTimes(1);
      });

      it('is released with the intersection observer when the anchor goes away', () => {
        let current: HTMLElement | null = anchor;
        const follower = follow({ onAnchorMove: { anchor: () => current, onMove: jest.fn() } });

        follower.start();
        current = null;
        follower.watchAnchor();

        expect(FakeResizeObserver.instances).toHaveLength(1);
        expect(FakeResizeObserver.instances[0].disconnect).toHaveBeenCalledTimes(1);
      });

      it('arms the intersection observer alone where ResizeObserver is missing', () => {
        Reflect.deleteProperty(window, 'ResizeObserver');

        expect(() => follow({ onAnchorMove: { anchor: () => anchor, onMove: jest.fn() } }).start()).not.toThrow();
        expect(FakeObserver.instances).toHaveLength(1);
        expect(FakeResizeObserver.instances).toHaveLength(0);
      });
    });

    it('does nothing where IntersectionObserver is missing', () => {
      Reflect.deleteProperty(window, 'IntersectionObserver');

      expect(() => follow({ onAnchorMove: { anchor: () => anchor, onMove: jest.fn() } }).start()).not.toThrow();
      expect(FakeObserver.instances).toHaveLength(0);
    });
  });
});

describe('decideCellPopupScroll', () => {
  it('does nothing for a popup that is not open', () => {
    expect(decideCellPopupScroll(null, 'grid', true)).toBe('none');
    expect(decideCellPopupScroll(null, 'outside', false)).toBe('none');
  });

  it('closes a popup a hover opened on the grid\'s own scroll, also while its cell stays in view', () => {
    expect(decideCellPopupScroll('hover', 'grid', true)).toBe('close');
    expect(decideCellPopupScroll('hover', 'grid', false)).toBe('close');
  });

  it('keeps a popup the selection or an edit opened at its cell on the grid\'s own scroll', () => {
    expect(decideCellPopupScroll('selection', 'grid', true)).toBe('follow');
    expect(decideCellPopupScroll('edit', 'grid', true)).toBe('follow');
  });

  it('hides a popup the selection or an edit opened while its cell is not wholly in the view', () => {
    expect(decideCellPopupScroll('selection', 'grid', false)).toBe('hide');
    expect(decideCellPopupScroll('edit', 'grid', false)).toBe('hide');
    expect(decideCellPopupScroll('selection', 'outside', false)).toBe('hide');
    expect(decideCellPopupScroll('edit', 'outside', false)).toBe('hide');
  });

  it('keeps every popup at its cell on a scroll outside the grid while the cell is in view', () => {
    expect(decideCellPopupScroll('hover', 'outside', true)).toBe('follow');
    expect(decideCellPopupScroll('selection', 'outside', true)).toBe('follow');
    expect(decideCellPopupScroll('edit', 'outside', true)).toBe('follow');
  });

  it('keeps a popup the pointer opened at its cell on a scroll outside the grid, also once the cell left the view', () => {
    expect(decideCellPopupScroll('hover', 'outside', false)).toBe('follow');
  });
});

describe('createPopupFollower with `cellPopup`', () => {
  let grid: TestGrid;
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
   * Builds a follower for a popup that hangs off a cell, with the opener and the cell's view state a test sets.
   *
   * @param {object} state The popup's state.
   * @param {CellPopupOpener|null} state.openedBy What opened the popup, or `null` while it is closed.
   * @param {boolean} state.inView Whether its cell is in the view.
   * @returns {object}
   */
  function followCell(state: { openedBy: CellPopupOpener | null, inView: boolean }) {
    const hooks = createHooks();
    const follow = jest.fn();
    const close = jest.fn();
    const hide = jest.fn();
    const isCellInView = jest.fn(() => state.inView);
    const follower = createPopupFollower({
      hot: grid,
      eventManager,
      cellPopup: {
        addHook: hooks.addHook,
        openedBy: () => state.openedBy,
        isCellInView,
        follow,
        hide,
        close,
      },
    });

    return { hooks, follow, hide, close, isCellInView, follower };
  }

  it('registers `afterScroll` through the owner\'s registrar once, at creation', () => {
    const { hooks } = followCell({ openedBy: null, inView: true });

    expect(hooks.registered.map(entry => entry.name)).toEqual(['afterScroll']);
  });

  it('closes a popup a hover opened when the grid scrolls its cells', () => {
    const { hooks, follow, close } = followCell({ openedBy: 'hover', inView: true });

    hooks.run('afterScroll');

    expect(close).toHaveBeenCalledTimes(1);
    expect(follow).not.toHaveBeenCalled();
  });

  it('places a popup the selection opened again when the grid scrolls and its cell stays in view', () => {
    const { hooks, follow, close } = followCell({ openedBy: 'selection', inView: true });

    hooks.run('afterScroll');

    expect(follow).toHaveBeenCalledTimes(1);
    expect(close).not.toHaveBeenCalled();
  });

  it('hides a popup an edit opened while the grid scrolled its cell out of the view, and shows it back after', () => {
    const state = { openedBy: 'edit' as CellPopupOpener | null, inView: true };
    const { hooks, follow, hide, close } = followCell(state);

    hooks.run('afterScroll');
    state.inView = false;
    hooks.run('afterScroll');

    expect(follow).toHaveBeenCalledTimes(1);
    expect(hide).toHaveBeenCalledTimes(1);

    state.inView = true;
    hooks.run('afterScroll');

    expect(follow).toHaveBeenCalledTimes(2);
    expect(hide).toHaveBeenCalledTimes(1);
    expect(close).not.toHaveBeenCalled();
  });

  it('closes, never hides, a popup a hover opened on the grid\'s own scroll, whatever the view', () => {
    const { hooks, hide, close } = followCell({ openedBy: 'hover', inView: false });

    hooks.run('afterScroll');

    expect(close).toHaveBeenCalledTimes(1);
    expect(hide).not.toHaveBeenCalled();
  });

  it('does not ask for the cell, and calls nothing, while the popup is closed', () => {
    const { hooks, follow, close, isCellInView, follower } = followCell({ openedBy: null, inView: true });

    follower.start();
    hooks.run('afterScroll');
    scroll(outside);
    window.dispatchEvent(new Event('resize'));

    expect(isCellInView).not.toHaveBeenCalled();
    expect(follow).not.toHaveBeenCalled();
    expect(close).not.toHaveBeenCalled();
  });

  it('places a popup a hover opened again on a scroll outside the grid, between start() and stop()', () => {
    const { follow, close, follower } = followCell({ openedBy: 'hover', inView: true });

    scroll(outside);
    follower.start();
    scroll(outside);
    scroll(document);
    follower.stop();
    scroll(outside);

    expect(follow).toHaveBeenCalledTimes(2);
    expect(close).not.toHaveBeenCalled();
  });

  it('hides a popup whose cell a scroll outside the grid or a resize moved out of the view', () => {
    const { follow, hide, close, follower } = followCell({ openedBy: 'selection', inView: false });

    follower.start();
    scroll(outside);
    window.dispatchEvent(new Event('resize'));

    expect(hide).toHaveBeenCalledTimes(2);
    expect(close).not.toHaveBeenCalled();
    expect(follow).not.toHaveBeenCalled();
  });

  it('leaves a scroll inside the grid to the grid\'s own scroll hook', () => {
    const { follow, close, follower } = followCell({ openedBy: 'hover', inView: true });

    follower.start();
    scroll(grid.inner);

    expect(follow).not.toHaveBeenCalled();
    expect(close).not.toHaveBeenCalled();
  });

  it('calls nothing once the grid is destroyed', () => {
    const { hooks, follow, close, follower } = followCell({ openedBy: 'selection', inView: true });

    follower.start();
    grid.isDestroyed = true;
    hooks.run('afterScroll');
    scroll(outside);

    expect(follow).not.toHaveBeenCalled();
    expect(close).not.toHaveBeenCalled();
  });

  describe('with `gridScrollOnly`', () => {
    /**
     * Builds a follower for a cell popup that answers a scroll outside the grid and a resize itself.
     *
     * @param {object} state The popup's state.
     * @param {CellPopupOpener|null} state.openedBy What opened the popup, or `null` while it is closed.
     * @param {boolean} state.inView Whether its cell is in the view.
     * @returns {object}
     */
    function followGridScrollOnly(state: { openedBy: CellPopupOpener | null, inView: boolean }) {
      const hooks = createHooks();
      const follow = jest.fn();
      const close = jest.fn();
      const hide = jest.fn();
      const onScroll = jest.fn();
      const onResize = jest.fn();
      const isCellInView = jest.fn(() => state.inView);
      const follower = createPopupFollower({
        hot: grid,
        eventManager,
        onScroll,
        onResize,
        cellPopup: {
          addHook: hooks.addHook,
          openedBy: () => state.openedBy,
          isCellInView,
          follow,
          hide,
          close,
          gridScrollOnly: true,
        },
      });

      return { hooks, follow, hide, close, onScroll, onResize, isCellInView, follower };
    }

    it('does not run the rule on a scroll outside the grid or a resize, and leaves them to the owner', () => {
      const { follow, close, onScroll, onResize, isCellInView, follower } =
        followGridScrollOnly({ openedBy: 'selection', inView: false });

      follower.start();
      scroll(outside);
      window.dispatchEvent(new Event('resize'));

      expect(onScroll).toHaveBeenCalledTimes(1);
      expect(onResize).toHaveBeenCalledTimes(1);
      expect(isCellInView).not.toHaveBeenCalled();
      expect(follow).not.toHaveBeenCalled();
      expect(close).not.toHaveBeenCalled();
    });

    it('does not place a popup a hover opened again on a scroll outside the grid', () => {
      const { follow, close, follower } = followGridScrollOnly({ openedBy: 'hover', inView: true });

      follower.start();
      scroll(outside);
      scroll(document);

      expect(follow).not.toHaveBeenCalled();
      expect(close).not.toHaveBeenCalled();
    });

    it('still runs the rule on the grid\'s own scroll', () => {
      const state = { openedBy: 'selection' as CellPopupOpener | null, inView: true };
      const { hooks, follow, hide, close, follower } = followGridScrollOnly(state);

      follower.start();
      hooks.run('afterScroll');
      state.inView = false;
      hooks.run('afterScroll');

      expect(follow).toHaveBeenCalledTimes(1);
      expect(hide).toHaveBeenCalledTimes(1);
      expect(close).not.toHaveBeenCalled();
    });
  });
});
