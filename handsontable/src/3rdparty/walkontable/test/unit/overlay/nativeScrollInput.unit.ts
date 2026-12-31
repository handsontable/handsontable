import EventManager from '../../../../../eventManager';
import { isMacOS, setPlatformMeta } from '../../../../../helpers/browser';
import {
  NativeScrollInput,
  type NativeScrollInputDeps,
} from '../../../src/overlay/scroll/nativeScrollInput';

describe('NativeScrollInput#registerScrollableElementListeners', () => {
  /**
   * Builds a NativeScrollInput over a real EventManager, with the master holder scrolling both axes
   * and two clones (one of them scroll-mirrored). The scrollable element can be swapped to model a
   * change of the scroll owner.
   *
   * @returns {object} The input under test, its event manager, the elements it binds to, and the
   * counters of the dependency calls a rebind makes.
   */
  const createInput = () => {
    const rootWindow = window;
    const rootDocument = document;
    const wtRootElement = document.createElement('div');
    const mirroredCloneHolder = document.createElement('div');
    const cornerCloneHolder = document.createElement('div');
    const state = { scrollableElement: document.createElement('div') as HTMLElement | Window };
    const counters = {
      resetStickyScroll: 0,
      registerStickyScrollListeners: 0,
      observeResize: 0,
      notifyScrolledForScrollbarVisibility: 0,
      syncScrollPositions: 0,
    };
    const eventManager = new EventManager();
    const masterOverlay = {
      get mainTableScrollableElement() {
        return state.scrollableElement;
      },
    };
    const mirroredOverlay = { clone: { wtTable: { holder: mirroredCloneHolder } } };
    const cornerOverlay = { clone: { wtTable: { holder: cornerCloneHolder } } };
    const deps = {
      wtSettings: { getSetting: () => false },
      rootDocument,
      rootWindow,
      geometryReader: {
        getComputedStyle: (element: Element) => rootWindow.getComputedStyle(element),
      },
      wtTable: { wtRootElement },
      eventManager,
      getTopOverlay: () => masterOverlay,
      getInlineStartOverlay: () => masterOverlay,
      getCloneableOverlays: () => [mirroredOverlay, cornerOverlay],
      getScrollMirroredOverlays: () => [mirroredOverlay],
      getScrollableElement: () => state.scrollableElement,
      registerStickyScrollListeners: () => {
        counters.registerStickyScrollListeners += 1;
      },
      resetStickyScroll: () => {
        counters.resetStickyScroll += 1;
      },
      observeResize: () => {
        counters.observeResize += 1;
      },
      notifyScrolledForScrollbarVisibility: () => {
        counters.notifyScrolledForScrollbarVisibility += 1;
      },
      syncScrollPositions: () => {
        counters.syncScrollPositions += 1;
      },
    } as unknown as NativeScrollInputDeps;

    return {
      input: new NativeScrollInput(deps),
      eventManager,
      state,
      counters,
      elements: { wtRootElement, mirroredCloneHolder, cornerCloneHolder },
    };
  };

  /**
   * Lists the listeners the event manager holds on one target, as `event` names.
   *
   * @param {EventManager} eventManager The event manager.
   * @param {EventTarget} target The listened element.
   * @returns {string[]}
   */
  const listenersOn = (eventManager: EventManager, target: EventTarget) =>
    (eventManager.context?.eventListeners ?? [])
      .filter(entry => entry.element === target)
      .map(entry => entry.event)
      .sort();

  let spies: jest.SpyInstance[] = [];

  afterEach(() => {
    spies.forEach(spy => spy.mockRestore());
    spies = [];
  });

  it('should add no listener to the window or the document on a rebind', () => {
    const { input, eventManager } = createInput();

    input.registerListeners();

    spies = [
      jest.spyOn(window, 'addEventListener'),
      jest.spyOn(document, 'addEventListener'),
      jest.spyOn(document.documentElement, 'addEventListener'),
    ];

    input.registerScrollableElementListeners();

    spies.forEach(spy => expect(spy).not.toHaveBeenCalled());
    expect(listenersOn(eventManager, document.documentElement)).toEqual(['keydown', 'keyup']);
    expect(listenersOn(eventManager, document)).toEqual(['visibilitychange']);
    expect(listenersOn(eventManager, window)).toEqual(['resize']);

    eventManager.destroy();
  });

  it('should register the page listeners and the sticky-scroll listeners once', () => {
    const { input, eventManager, counters } = createInput();

    input.registerListeners();
    input.registerScrollableElementListeners();
    input.registerScrollableElementListeners();

    expect(counters.registerStickyScrollListeners).toBe(1);
    expect(listenersOn(eventManager, window)).toEqual(['resize']);

    eventManager.destroy();
  });

  it('should replace the scroll and wheel listeners instead of adding duplicates', () => {
    const { input, eventManager, state, elements } = createInput();

    input.registerListeners();

    const countAfterInit = eventManager.context?.eventListeners.length;

    input.registerScrollableElementListeners();
    input.registerScrollableElementListeners();

    expect(eventManager.context?.eventListeners.length).toBe(countAfterInit);
    expect(listenersOn(eventManager, state.scrollableElement)).toEqual(['scroll']);
    expect(listenersOn(eventManager, elements.wtRootElement)).toEqual(['wheel']);
    expect(listenersOn(eventManager, elements.mirroredCloneHolder)).toEqual(['scroll', 'wheel']);
    expect(listenersOn(eventManager, elements.cornerCloneHolder)).toEqual(['wheel']);

    eventManager.destroy();
  });

  it('should move the scroll listener to a new scrollable element', () => {
    const { input, eventManager, state } = createInput();

    input.registerListeners();

    const previousElement = state.scrollableElement;
    const nextElement = document.createElement('div');
    const previousRemove = jest.spyOn(previousElement, 'removeEventListener');
    const nextAdd = jest.spyOn(nextElement, 'addEventListener');

    spies = [previousRemove, nextAdd];
    state.scrollableElement = nextElement;
    input.registerScrollableElementListeners();

    expect(listenersOn(eventManager, previousElement)).toEqual([]);
    expect(listenersOn(eventManager, nextElement)).toEqual(['scroll']);
    expect(previousRemove).toHaveBeenCalledWith('scroll', expect.any(Function), { passive: true });
    expect(nextAdd).toHaveBeenCalledWith('scroll', expect.any(Function), { passive: true });

    eventManager.destroy();
  });

  it('should reset the sticky scroll and observe the resize on every rebind', () => {
    const { input, eventManager, counters } = createInput();

    input.registerListeners();

    expect(counters.resetStickyScroll).toBe(1);
    expect(counters.observeResize).toBe(1);

    input.registerScrollableElementListeners();

    expect(counters.resetStickyScroll).toBe(2);
    expect(counters.observeResize).toBe(2);

    eventManager.destroy();
  });

  it('should keep the arrow-key state after a rebind, so a key-driven scroll skips the scrollbar band', () => {
    const { input, eventManager, state, counters } = createInput();

    input.registerListeners();
    state.scrollableElement = document.createElement('div');
    input.registerScrollableElementListeners();

    const scrollableElement = state.scrollableElement as HTMLElement;
    const arrowDown = new KeyboardEvent('keydown', { bubbles: true });

    Object.defineProperty(arrowDown, 'keyCode', { value: 40 });
    document.documentElement.dispatchEvent(arrowDown);
    scrollableElement.dispatchEvent(new Event('scroll'));

    expect(counters.notifyScrolledForScrollbarVisibility).toBe(0);
    expect(counters.syncScrollPositions).toBe(1);

    document.documentElement.dispatchEvent(new KeyboardEvent('keyup', { bubbles: true }));
    scrollableElement.dispatchEvent(new Event('scroll'));

    expect(counters.notifyScrolledForScrollbarVisibility).toBe(1);
    expect(counters.syncScrollPositions).toBe(2);

    eventManager.destroy();
  });

  it('should re-bind the wheel listeners as passive only while the window scrolls the grid', () => {
    const { input, eventManager, state, elements } = createInput();
    const rootAdd = jest.spyOn(elements.wtRootElement, 'addEventListener');
    const cloneAdd = jest.spyOn(elements.cornerCloneHolder, 'addEventListener');
    const lastWheelOptions = (spy: jest.SpyInstance) =>
      spy.mock.calls.filter(([eventName]) => eventName === 'wheel').at(-1)?.[2];

    spies = [rootAdd, cloneAdd];
    input.registerListeners();

    expect(lastWheelOptions(rootAdd)).toEqual({ passive: false });
    expect(lastWheelOptions(cloneAdd)).toEqual({ passive: false });

    state.scrollableElement = window;
    input.registerScrollableElementListeners();

    expect(lastWheelOptions(rootAdd)).toEqual({ passive: true });
    expect(lastWheelOptions(cloneAdd)).toEqual({ passive: true });

    state.scrollableElement = document.createElement('div');
    input.registerScrollableElementListeners();

    expect(lastWheelOptions(rootAdd)).toEqual({ passive: false });
    expect(lastWheelOptions(cloneAdd)).toEqual({ passive: false });
    expect(listenersOn(eventManager, elements.wtRootElement)).toEqual(['wheel']);

    eventManager.destroy();
  });
});

describe('NativeScrollInput wheel at the horizontal edge', () => {
  let eventManager: EventManager;
  let macOS: boolean;

  beforeEach(() => {
    macOS = isMacOS();
  });

  afterEach(() => {
    setPlatformMeta({ platform: macOS ? 'MacIntel' : 'Win32' });
    eventManager?.destroy();
    document.body.innerHTML = '';
  });

  /**
   * Gives an element a horizontal scroll range, which jsdom has no layout for.
   *
   * @param {HTMLElement} element The element.
   * @param {number} clientWidth The width of its view.
   * @param {number} scrollWidth The width of its content.
   * @param {number} scrollLeft Where it is scrolled to.
   */
  const setRange = (element: HTMLElement, clientWidth: number, scrollWidth: number, scrollLeft: number) => {
    Object.defineProperty(element, 'clientWidth', { configurable: true, value: clientWidth });
    Object.defineProperty(element, 'scrollWidth', { configurable: true, value: scrollWidth });
    element.scrollLeft = scrollLeft;
  };

  /**
   * Builds the input over a master holder with one cell in it. Neither axis moves, which is what the
   * translation reports at an edge, unless a test turns `state.movesColumns` or
   * `state.movesRows` on.
   *
   * @param {object} [options] The shape of the grid.
   * @param {number} [options.scrollLeft] The holder's scroll offset, out of a range of 400.
   * @param {number} [options.scrollWidth] The width of the holder's content; its view is 100 wide.
   * @param {boolean} [options.rtl] Whether the holder is laid out right to left.
   * @param {boolean} [options.windowOwnsColumns] Whether the window scrolls the columns.
   * @returns {object} The cell to turn the wheel over, the holder, and the state that says what
   *   the grid can move.
   */
  const createGrid = ({ scrollLeft = 0, scrollWidth = 500, rtl = false, windowOwnsColumns = false } = {}) => {
    const wtRootElement = document.createElement('div');
    const holder = document.createElement('div');
    const cell = document.createElement('div');
    const state = { movesColumns: false, movesRows: false };

    holder.style.overflow = 'auto';
    holder.style.direction = rtl ? 'rtl' : 'ltr';
    holder.appendChild(cell);
    wtRootElement.appendChild(holder);
    document.body.appendChild(wtRootElement);
    setRange(holder, 100, scrollWidth, scrollLeft);
    eventManager = new EventManager();

    const input = new NativeScrollInput({
      wtSettings: { getSetting: () => false },
      rootDocument: document,
      rootWindow: window,
      geometryReader: {
        getComputedStyle: (element: Element) => window.getComputedStyle(element),
        getMaximumScrollLeft: (element: HTMLElement) => element.scrollWidth - element.clientWidth,
        getMaximumScrollTop: (element: HTMLElement) => element.scrollHeight - element.clientHeight,
      },
      wtTable: { wtRootElement, holder },
      eventManager,
      getTopOverlay: () => ({ mainTableScrollableElement: holder }),
      getInlineStartOverlay: () => ({ mainTableScrollableElement: windowOwnsColumns ? window : holder }),
      getCloneableOverlays: () => [],
      getScrollMirroredOverlays: () => [],
      getScrollableElement: () => holder,
      scrollVertically: () => state.movesRows,
      scrollHorizontally: () => state.movesColumns,
      registerStickyScrollListeners: () => {},
      resetStickyScroll: () => {},
      observeResize: () => {},
    } as unknown as NativeScrollInputDeps);

    input.registerScrollableElementListeners();

    return { cell, holder, state };
  };

  /**
   * Turns the wheel over an element and reports whether the input canceled the event.
   *
   * @param {HTMLElement} element The element under the pointer.
   * @param {object} init The wheel event init dictionary.
   * @param {number} [time] The time stamp of the event, in milliseconds.
   * @returns {boolean}
   */
  const isCanceled = (element: HTMLElement, init: WheelEventInit, time = 0) => {
    const event = new WheelEvent('wheel', { bubbles: true, cancelable: true, ...init });

    Object.defineProperty(event, 'timeStamp', { value: time });
    element.dispatchEvent(event);

    return event.defaultPrevented;
  };

  it('should cancel a sideways wheel past the start edge and past the end edge', () => {
    expect(isCanceled(createGrid({ scrollLeft: 0 }).cell, { deltaX: -10 })).toBe(true);
    expect(isCanceled(createGrid({ scrollLeft: 400 }).cell, { deltaX: 10 })).toBe(true);
  });

  it('should cancel a sideways wheel past both edges of an RTL grid, which scrolls into negative offsets', () => {
    expect(isCanceled(createGrid({ rtl: true, scrollLeft: 0 }).cell, { deltaX: 10 })).toBe(true);
    expect(isCanceled(createGrid({ rtl: true, scrollLeft: -400 }).cell, { deltaX: -10 })).toBe(true);
  });

  it('should not cancel a wheel too small to move a grid that is not at its edge', () => {
    expect(isCanceled(createGrid({ scrollLeft: 200 }).cell, { deltaX: -0.3 })).toBe(false);
    expect(isCanceled(createGrid({ rtl: true, scrollLeft: -200 }).cell, { deltaX: 0.3 })).toBe(false);
  });

  it('should not cancel a wheel that is mostly vertical, or as vertical as it is sideways', () => {
    expect(isCanceled(createGrid().cell, { deltaX: -10, deltaY: -20 })).toBe(false);
    expect(isCanceled(createGrid().cell, { deltaX: -10, deltaY: -10 })).toBe(false);
  });

  it('should not cancel a wheel with Ctrl held, which zooms the page', () => {
    expect(isCanceled(createGrid().cell, { deltaX: -10, ctrlKey: true })).toBe(false);
  });

  it('should not cancel a Shift + vertical wheel, which the browser converts itself', () => {
    setPlatformMeta({ platform: 'Win32' });

    expect(isCanceled(createGrid().cell, { deltaY: -10, shiftKey: true })).toBe(false);
  });

  it('should not cancel a sideways wheel when the columns fit, or when the window scrolls them', () => {
    expect(isCanceled(createGrid({ scrollWidth: 100 }).cell, { deltaX: -10 })).toBe(false);
    expect(isCanceled(createGrid({ windowOwnsColumns: true }).cell, { deltaX: -10 })).toBe(false);
  });

  it('should leave the wheel to an element inside the cell until that one reaches its own edge', () => {
    const { cell } = createGrid();
    const inner = document.createElement('div');

    inner.style.overflowX = 'auto';
    cell.appendChild(inner);
    setRange(inner, 50, 150, 40);

    expect(isCanceled(inner, { deltaX: -10 })).toBe(false);

    inner.scrollLeft = 0;

    expect(isCanceled(inner, { deltaX: -10 })).toBe(true);
  });

  it('should cancel a sideways wheel over an element that only clips its content', () => {
    const { cell } = createGrid();
    const clipped = document.createElement('div');

    clipped.style.overflow = 'hidden';
    cell.appendChild(clipped);
    setRange(clipped, 50, 150, 40);

    expect(isCanceled(clipped, { deltaX: -10 })).toBe(true);
  });

  it('should leave the wheel to a text input that can still scroll, whose overflow is not `auto`', () => {
    const { cell } = createGrid();
    const input = document.createElement('input');

    input.style.overflowX = 'clip';
    cell.appendChild(input);
    setRange(input, 50, 150, 40);

    expect(isCanceled(input, { deltaX: -10 })).toBe(false);
  });

  it('should leave the wheel to an element that can still scroll inside an open shadow root', () => {
    const { cell } = createGrid();
    const inner = document.createElement('div');

    inner.style.overflowX = 'auto';
    cell.attachShadow({ mode: 'open' }).appendChild(inner);
    setRange(inner, 50, 150, 40);

    const event = new WheelEvent('wheel', { bubbles: true, composed: true, cancelable: true, deltaX: -10 });

    inner.dispatchEvent(event);

    expect(event.defaultPrevented).toBe(false);
  });

  it('should count a holder a rounding pixel short of its range as being at the edge', () => {
    expect(isCanceled(createGrid({ scrollLeft: 399 }).cell, { deltaX: 0.3 })).toBe(true);
    expect(isCanceled(createGrid({ scrollLeft: 398 }).cell, { deltaX: 0.3 })).toBe(false);
  });

  it('should cancel at the edge when the host filters the grid out of the composed path', () => {
    const { cell } = createGrid();
    const event = new WheelEvent('wheel', { bubbles: true, cancelable: true, deltaX: -10 });

    document.body.style.overflowX = 'auto';
    setRange(document.body, 100, 500, 200);
    event.composedPath = () => [document.body, document, window];
    cell.dispatchEvent(event);
    document.body.removeAttribute('style');

    expect(event.defaultPrevented).toBe(true);
  });

  it('should keep canceling the small uneven steps of a swipe that began sideways', () => {
    const { cell } = createGrid();

    expect(isCanceled(cell, { deltaX: -1 }, 0)).toBe(true);
    expect(isCanceled(cell, { deltaX: -1, deltaY: -1 }, 100)).toBe(true);
    expect(isCanceled(cell, { deltaX: 0, deltaY: -2 }, 590)).toBe(true);
    expect(isCanceled(cell, { deltaX: -3, deltaY: -2 }, 900)).toBe(true);
  });

  it('should cancel the uneven steps of a swipe that still scrolls the columns', () => {
    const { cell, state } = createGrid({ scrollLeft: 200 });

    state.movesColumns = true;
    expect(isCanceled(cell, { deltaX: -10 }, 0)).toBe(true);

    state.movesColumns = false;
    expect(isCanceled(cell, { deltaX: 0, deltaY: -1 }, 20)).toBe(true);
    expect(isCanceled(cell, { deltaX: -0.3 }, 40)).toBe(true);
  });

  it('should leave a vertical wheel right after a sideways swipe to the page', () => {
    const { cell } = createGrid();

    isCanceled(cell, { deltaX: -10 }, 0);

    expect(isCanceled(cell, { deltaY: -60 }, 20)).toBe(false);
    expect(isCanceled(cell, { deltaY: -1 }, 40)).toBe(false);
  });

  it('should let go of a swipe that turns vertical in small steps', () => {
    const { cell } = createGrid();

    isCanceled(cell, { deltaX: -10 }, 0);

    const canceled = Array.from({ length: 6 }, (_, index) => isCanceled(cell, { deltaY: -10 }, 20 + (index * 20)));

    expect(canceled).toEqual([true, true, true, false, false, false]);
  });

  it('should follow a long swipe whose vertical steps add up, as long as it keeps moving sideways', () => {
    const { cell } = createGrid();
    const canceled = Array.from({ length: 6 }, (_, index) => [
      isCanceled(cell, { deltaX: -20 }, index * 40),
      isCanceled(cell, { deltaY: -15 }, (index * 40) + 20),
    ]).flat();

    expect(canceled).toEqual(Array(12).fill(true));
  });

  it('should let go of a vertical scroll with small sideways steps in it, and not catch it again', () => {
    const { cell } = createGrid();
    const canceled = Array.from({ length: 12 }, (_, index) => {
      isCanceled(cell, { deltaX: -1 }, index * 40);

      return isCanceled(cell, { deltaY: -8 }, (index * 40) + 20);
    });

    expect(canceled).toEqual([...Array(4).fill(true), ...Array(8).fill(false)]);
  });

  it('should follow a swipe again when the gesture turns from vertical back to sideways', () => {
    const { cell } = createGrid();

    isCanceled(cell, { deltaX: -10 }, 0);
    isCanceled(cell, { deltaY: -500 }, 20);
    isCanceled(cell, { deltaX: -40 }, 40);

    expect(isCanceled(cell, { deltaX: -1, deltaY: -1 }, 60)).toBe(true);
  });

  it('should not follow a swipe when all columns fit, even if it scrolled the rows', () => {
    const { cell, state } = createGrid({ scrollWidth: 100 });

    state.movesRows = true;
    isCanceled(cell, { deltaX: -20, deltaY: 3 }, 0);
    state.movesRows = false;

    expect(isCanceled(cell, { deltaX: -20 }, 20)).toBe(false);
  });

  it('should stop following a swipe once all columns fit', () => {
    const { cell, holder } = createGrid();

    isCanceled(cell, { deltaX: -10 }, 0);
    setRange(holder, 100, 100, 0);

    expect(isCanceled(cell, { deltaX: -10 }, 20)).toBe(false);
  });

  it('should let go of a swipe after a pause', () => {
    const { cell } = createGrid();

    isCanceled(cell, { deltaX: -10 }, 0);

    expect(isCanceled(cell, { deltaX: -1, deltaY: -1 }, 501)).toBe(false);
  });

  it('should not follow a swipe over columns the window scrolls', () => {
    const { cell, state } = createGrid({ windowOwnsColumns: true });

    state.movesColumns = true;
    isCanceled(cell, { deltaX: -10 }, 0);
    state.movesColumns = false;

    expect(isCanceled(cell, { deltaX: -1, deltaY: -1 }, 20)).toBe(false);
  });

  it('should leave an uneven step of a swipe to an element inside the cell that can scroll', () => {
    const { cell } = createGrid();
    const inner = document.createElement('div');

    inner.style.overflowX = 'auto';
    inner.style.overflowY = 'auto';
    cell.appendChild(inner);
    setRange(inner, 50, 150, 0);
    Object.defineProperty(inner, 'clientHeight', { configurable: true, value: 50 });
    Object.defineProperty(inner, 'scrollHeight', { configurable: true, value: 150 });
    inner.scrollTop = 40;

    expect(isCanceled(inner, { deltaX: -10 }, 0)).toBe(true);
    expect(isCanceled(inner, { deltaX: -1, deltaY: -1 }, 20)).toBe(false);

    inner.scrollTop = 0;

    expect(isCanceled(inner, { deltaX: -1, deltaY: -1 }, 40)).toBe(true);
  });
});
