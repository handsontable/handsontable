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
});
