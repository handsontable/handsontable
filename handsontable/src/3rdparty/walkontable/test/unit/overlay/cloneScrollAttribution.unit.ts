import EventManager from '../../../../../eventManager';
import {
  NativeScrollInput,
  type NativeScrollInputDeps,
} from '../../../src/overlay/scroll/nativeScrollInput';
import { ScrollAttribution, bindScrollAttribution } from '../../../src/overlay/scroll/scrollAttribution';
import { RowBandHold } from '../../../src/viewport/rowBandHold';

describe('a scroll of a clone holder, forwarded to the rows', () => {
  /**
   * Builds the scroll input over a real event manager, a real attribution with its DOM listeners, and a
   * real row hold. The master holder scrolls the rows; the inline-start clone holder is scroll-mirrored
   * and stands beside the master's root, as in the grid.
   * The two scroll writers stand in for `Overlays#scrollVertically()` (the engine's own write) and
   * `Overlays#forwardVerticalScroll()` (a write with the verdict of its origin).
   *
   * @returns {object} The parts of the layout and the helpers that drive it.
   */
  const createLayout = () => {
    const root = document.createElement('div');
    const masterRoot = document.createElement('div');
    const masterHolder = document.createElement('div');
    const cloneHolder = document.createElement('div');
    const cloneHeader = document.createElement('div');
    const eventManager = new EventManager();
    const attribution = new ScrollAttribution();
    const hold = new RowBandHold();
    const cloneTarget = { top: 0, left: 0 };
    const writes = { own: 0, forwarded: [] as boolean[] };
    const masterOverlay = { mainTableScrollableElement: masterHolder };
    const cloneOverlay = { clone: { wtTable: { holder: cloneHolder } } };
    const moveMaster = (delta: number) => {
      const previous = masterHolder.scrollTop;

      masterHolder.scrollTop += delta;

      return previous !== masterHolder.scrollTop;
    };
    const deps = {
      wtSettings: { getSetting: () => false },
      rootDocument: document,
      rootWindow: window,
      geometryReader: {
        getComputedStyle: (element: Element) => window.getComputedStyle(element),
        getMaximumScrollTop: () => 10000,
        getMaximumScrollLeft: () => 0,
      },
      wtTable: { wtRootElement: masterRoot },
      eventManager,
      getTopOverlay: () => masterOverlay,
      getInlineStartOverlay: () => masterOverlay,
      getCloneableOverlays: () => [cloneOverlay],
      getScrollMirroredOverlays: () => [cloneOverlay],
      getScrollableElement: () => masterHolder,
      getCloneScrollTarget: () => cloneTarget,
      recordClampedCloneScrollTarget: () => {},
      getScrollAttribution: () => attribution,
      scrollVertically: (delta: number) => {
        const moved = moveMaster(delta);

        if (moved) {
          writes.own += 1;
          attribution.noteEngineWrite(masterHolder.scrollTop);
        }

        return moved;
      },
      forwardVerticalScroll: (delta: number, originAttributed: boolean) => {
        const moved = moveMaster(delta);

        if (moved) {
          writes.forwarded.push(originAttributed);
          attribution.noteForwardedWrite(masterHolder.scrollTop, originAttributed);
        }

        return moved;
      },
      scrollHorizontally: () => false,
      registerStickyScrollListeners: () => {},
      resetStickyScroll: () => {},
      resetResizeCount: () => {},
      observeResize: () => {},
      notifyScrolledForScrollbarVisibility: () => {},
      syncScrollPositions: () => {
        cloneTarget.top = masterHolder.scrollTop;
        cloneHolder.scrollTop = masterHolder.scrollTop;
      },
    } as unknown as NativeScrollInputDeps;
    const input = new NativeScrollInput(deps);

    cloneHolder.appendChild(cloneHeader);
    masterRoot.appendChild(masterHolder);
    root.append(masterRoot, cloneHolder);
    document.body.appendChild(root);
    bindScrollAttribution(attribution, {
      eventManager,
      rootDocument: document,
      rootElement: root,
      getVerticalScrollOwner: () => masterHolder,
    });
    input.registerListeners();

    /**
     * Runs the start of a master draw, as `runMasterDrawCycle` does.
     *
     * @returns {boolean} Whether the draw holds its rows.
     */
    const draw = () => hold.beginDraw({
      allowed: true,
      scrollPosition: masterHolder.scrollTop,
      renderEpoch: 1,
      totalRows: 1000,
      consumeScroll: () => attribution.consumeScroll(masterHolder.scrollTop),
    }).active;

    /**
     * Delivers the master's `scroll` event and draws.
     *
     * @returns {boolean} Whether the draw holds its rows.
     */
    const settle = () => {
      masterHolder.dispatchEvent(new Event('scroll', { bubbles: true }));

      return draw();
    };

    /**
     * Scrolls the clone holder the way the browser does for an element inside it, and delivers its
     * `scroll` event.
     *
     * @param {number} distance The distance the holder moves.
     */
    const scrollCloneBy = (distance: number) => {
      cloneHolder.scrollTop += distance;
      cloneHolder.dispatchEvent(new Event('scroll'));
    };

    /**
     * Dispatches an input event with the fields the attribution reads.
     *
     * @param {EventTarget} target The element the event is dispatched on.
     * @param {string} type The event type.
     * @param {object} fields The fields to define on the event.
     */
    const dispatchInput = (target: EventTarget, type: string, fields: Record<string, unknown> = {}) => {
      const event = new Event(type, { bubbles: true, cancelable: true });

      Object.entries(fields).forEach(([key, value]) => Object.defineProperty(event, key, { value }));
      target.dispatchEvent(event);
    };

    draw();

    return {
      input,
      attribution,
      hold,
      writes,
      masterHolder,
      cloneHolder,
      cloneHeader,
      draw,
      settle,
      scrollCloneBy,
      dispatchInput,
      destroy: () => {
        eventManager.destroy();
        root.remove();
      },
    };
  };

  let layout: ReturnType<typeof createLayout>;

  beforeEach(() => {
    layout = createLayout();
  });

  afterEach(() => {
    layout.destroy();
  });

  it('should put the clone holder back and move the rows by the same distance', () => {
    layout.scrollCloneBy(55);

    expect(layout.cloneHolder.scrollTop).toBe(0);
    expect(layout.masterHolder.scrollTop).toBe(55);
  });

  it('should start a hold when no input explains the scroll of the clone holder', () => {
    layout.scrollCloneBy(55);

    expect(layout.writes).toEqual({ own: 0, forwarded: [false] });
    expect(layout.settle()).toBe(true);
  });

  it('should start a hold when the draw runs before the rows\' own scroll event', () => {
    layout.scrollCloneBy(55);

    expect(layout.draw()).toBe(true);
  });

  it('should keep a hold through a scroll of the clone holder that no input explains', () => {
    layout.masterHolder.scrollTop = 120;

    expect(layout.settle()).toBe(true);

    layout.scrollCloneBy(60);

    expect(layout.settle()).toBe(true);

    layout.masterHolder.scrollTop += 30;

    expect(layout.settle()).toBe(true);

    layout.scrollCloneBy(-90);

    expect(layout.settle()).toBe(true);
    expect(layout.writes).toEqual({ own: 0, forwarded: [false, false] });
  });

  it('should not start a hold for a wheel over the clone holder, and should end one', () => {
    layout.dispatchInput(layout.cloneHolder, 'wheel', { deltaX: 0, deltaY: 80, deltaMode: 0 });

    expect(layout.masterHolder.scrollTop).toBe(80);
    expect(layout.writes).toEqual({ own: 1, forwarded: [] });
    expect(layout.settle()).toBe(false);

    layout.scrollCloneBy(40);

    expect(layout.settle()).toBe(true);

    layout.dispatchInput(layout.cloneHolder, 'wheel', { deltaX: 0, deltaY: 80, deltaMode: 0 });

    expect(layout.settle()).toBe(false);
  });

  it('should not start a hold for a touch pan over the clone holder', () => {
    layout.dispatchInput(layout.cloneHeader, 'touchstart', { touches: [{}] });
    layout.dispatchInput(layout.cloneHeader, 'touchmove', { touches: [{}] });
    layout.scrollCloneBy(45);

    expect(layout.writes.forwarded).toEqual([true]);
    expect(layout.settle()).toBe(false);
  });

  it('should not start a hold for the momentum that follows a lifted touch, until `scrollend`', () => {
    layout.dispatchInput(layout.cloneHeader, 'touchstart', { touches: [{}] });
    layout.dispatchInput(layout.cloneHeader, 'touchmove', { touches: [{}] });
    layout.dispatchInput(layout.cloneHeader, 'touchend', { touches: [] });
    layout.scrollCloneBy(45);

    expect(layout.settle()).toBe(false);

    layout.dispatchInput(layout.masterHolder, 'scrollend');
    layout.scrollCloneBy(45);

    expect(layout.writes.forwarded).toEqual([true, false]);
    expect(layout.settle()).toBe(true);
  });

  it('should start a hold for a scroll of the clone holder that follows a tap', () => {
    layout.dispatchInput(layout.cloneHeader, 'touchstart', { touches: [{}] });
    layout.dispatchInput(layout.cloneHeader, 'touchend', { touches: [] });
    layout.scrollCloneBy(45);

    expect(layout.settle()).toBe(true);
  });

  it('should keep the verdict of a pointer that was held when the clone holder scrolled', () => {
    layout.dispatchInput(layout.cloneHeader, 'pointerdown', { pointerType: 'mouse', button: 0, buttons: 1 });
    layout.scrollCloneBy(45);
    layout.dispatchInput(layout.cloneHeader, 'pointerup', { pointerType: 'mouse', button: 0, buttons: 0 });

    expect(layout.writes.forwarded).toEqual([true]);
    expect(layout.settle()).toBe(false);
  });

  it('should not start a hold for a key the browser scrolls the clone holder with', () => {
    layout.dispatchInput(layout.cloneHeader, 'keydown', { key: 'PageDown', keyCode: 34 });
    layout.scrollCloneBy(90);

    expect(layout.writes.forwarded).toEqual([true]);
    expect(layout.settle()).toBe(false);
  });

  it('should not start a hold when the grid moved the clone holder itself and noted it', () => {
    layout.cloneHolder.scrollTop = 48;
    layout.input.noteOwnCloneScrolls();
    layout.cloneHolder.dispatchEvent(new Event('scroll'));

    expect(layout.masterHolder.scrollTop).toBe(48);
    expect(layout.writes.forwarded).toEqual([true]);
    expect(layout.settle()).toBe(false);
  });

  it('should take the next scroll of the clone holder for the browser\'s own after a noted one', () => {
    layout.cloneHolder.scrollTop = 48;
    layout.input.noteOwnCloneScrolls();
    layout.cloneHolder.dispatchEvent(new Event('scroll'));
    layout.settle();
    layout.scrollCloneBy(-48);

    expect(layout.writes.forwarded).toEqual([true, false]);
    expect(layout.settle()).toBe(true);
  });

  it('should record nothing for a clone holder that sits where the engine left it', () => {
    layout.input.noteOwnCloneScrolls();
    layout.scrollCloneBy(48);

    expect(layout.writes.forwarded).toEqual([false]);
  });

  it('should drop a noted position once the clone holder is back where the engine left it', () => {
    layout.cloneHolder.scrollTop = 48;
    layout.input.noteOwnCloneScrolls();
    layout.cloneHolder.scrollTop = 0;
    layout.input.noteOwnCloneScrolls();
    layout.scrollCloneBy(48);

    expect(layout.writes.forwarded).toEqual([false]);
  });
});
