import {
  resolveOuterCorners,
  resolveProxyScrollbarColor,
  resolveScrollbarCorner,
  resolveScrollbarFrameClip,
  resolveScrollbarProxyLayout,
  ScrollbarProxies,
  type ScrollbarProxiesDeps,
  type ScrollbarProxyCandidates,
  type ScrollbarProxyInput,
} from '../../../src/overlay/scrollbarProxies';

/**
 * A holder with 15px classic gutters on both axes: a 615x355 border box around a 600x340 client box,
 * with the vertical scrollbar on the right (`viewX: 0`).
 *
 * @param {Partial<ScrollbarProxyInput['holder']>} overrides The measurements to change.
 * @returns {ScrollbarProxyInput['holder']}
 */
function holderBox(overrides: Partial<ScrollbarProxyInput['holder']> = {}): ScrollbarProxyInput['holder'] {
  return {
    x: 0,
    y: 0,
    boxWidth: 615,
    boxHeight: 355,
    viewX: 0,
    viewWidth: 600,
    viewHeight: 340,
    contentWidth: 2000,
    contentHeight: 10000,
    ...overrides,
  };
}

/**
 * The layout input for a grid that scrolls both axes in its holder.
 *
 * @param {Partial<ScrollbarProxyInput>} overrides The input to change.
 * @returns {ScrollbarProxyInput}
 */
function layoutInput(overrides: Partial<ScrollbarProxyInput> = {}): ScrollbarProxyInput {
  return {
    holder: holderBox(),
    rtl: false,
    insets: { top: 0, bottom: 0, start: 0, end: 0 },
    ownsVertical: true,
    ownsHorizontal: true,
    ...overrides,
  };
}

describe('scrollbar proxies', () => {
  describe('resolveScrollbarProxyLayout', () => {
    it('should leave both scrollbars to the holder when no header or frozen band takes part of an edge', () => {
      expect(resolveScrollbarProxyLayout(layoutInput())).toEqual({ vertical: null, horizontal: null });
    });

    it('should leave both scrollbars to the holder when it reserves no gutter (overlay scrollbars)', () => {
      const layout = resolveScrollbarProxyLayout(layoutInput({
        holder: holderBox({ boxWidth: 600, boxHeight: 340 }),
        insets: { top: 30, bottom: 20, start: 50, end: 40 },
      }));

      expect(layout).toEqual({ vertical: null, horizontal: null });
    });

    it('should leave an axis the holder does not own to the window', () => {
      const layout = resolveScrollbarProxyLayout(layoutInput({
        insets: { top: 30, bottom: 0, start: 50, end: 0 },
        ownsVertical: false,
      }));

      expect(layout.vertical).toBeNull();
      expect(layout.horizontal).not.toBeNull();
    });

    it('should not read one axis\'s gutter off the other', () => {
      const layout = resolveScrollbarProxyLayout(layoutInput({
        holder: holderBox({ boxWidth: 600 }),
        insets: { top: 30, bottom: 0, start: 50, end: 0 },
      }));

      expect(layout.vertical).toBeNull();
      expect(layout.horizontal?.proxy).toEqual({ left: 50, top: 340, width: 550, height: 15 });
    });

    it('should start the vertical scrollbar below the column headers and fill the strip above', () => {
      const { vertical } = resolveScrollbarProxyLayout(layoutInput({
        insets: { top: 30, bottom: 0, start: 0, end: 0 },
      }));

      expect(vertical).toEqual({
        proxy: { left: 600, top: 30, width: 15, height: 310 },
        spacer: 310 + (10000 - 340),
        fillers: [{ left: 600, top: 0, width: 15, height: 30 }],
      });
    });

    it('should start the horizontal scrollbar after the row headers and fill the strip before it', () => {
      const { horizontal } = resolveScrollbarProxyLayout(layoutInput({
        insets: { top: 0, bottom: 0, start: 50, end: 0 },
      }));

      expect(horizontal).toEqual({
        proxy: { left: 50, top: 340, width: 550, height: 15 },
        spacer: 550 + (2000 - 600),
        fillers: [{ left: 0, top: 340, width: 50, height: 15 }],
      });
    });

    it('should place each scrollbar between the frozen bands on both of its ends', () => {
      const layout = resolveScrollbarProxyLayout(layoutInput({
        insets: { top: 60, bottom: 40, start: 100, end: 80 },
      }));

      expect(layout.vertical).toEqual({
        proxy: { left: 600, top: 60, width: 15, height: 240 },
        spacer: 240 + (10000 - 340),
        fillers: [
          { left: 600, top: 0, width: 15, height: 60 },
          { left: 600, top: 300, width: 15, height: 40 },
        ],
      });
      expect(layout.horizontal).toEqual({
        proxy: { left: 100, top: 340, width: 420, height: 15 },
        spacer: 420 + (2000 - 600),
        fillers: [
          { left: 0, top: 340, width: 100, height: 15 },
          { left: 520, top: 340, width: 80, height: 15 },
        ],
      });
    });

    it('should cover the whole gutter edge with the proxy and its fillers, and leave the corner alone', () => {
      const { vertical, horizontal } = resolveScrollbarProxyLayout(layoutInput({
        insets: { top: 60, bottom: 40, start: 100, end: 80 },
      }));
      const boxes = [vertical, horizontal].map(axis => [axis!.proxy, ...axis!.fillers]);

      // The vertical gutter, top to bottom, ends where the client box ends: the corner below it is the
      // holder's, and so is the one at the horizontal gutter's end.
      expect(boxes[0].reduce((sum, box) => sum + box.height, 0)).toBe(340);
      expect(boxes[1].reduce((sum, box) => sum + box.width, 0)).toBe(600);
      expect(Math.max(...boxes[0].map(box => box.top + box.height))).toBe(340);
      expect(Math.max(...boxes[1].map(box => box.left + box.width))).toBe(600);
    });

    it('should place the boxes in the holder\'s offset parent', () => {
      const { vertical, horizontal } = resolveScrollbarProxyLayout(layoutInput({
        holder: holderBox({ x: 10, y: 5 }),
        insets: { top: 30, bottom: 0, start: 50, end: 0 },
      }));

      expect(vertical?.proxy).toEqual({ left: 610, top: 35, width: 15, height: 310 });
      expect(vertical?.fillers).toEqual([{ left: 610, top: 5, width: 15, height: 30 }]);
      expect(horizontal?.proxy).toEqual({ left: 60, top: 345, width: 550, height: 15 });
      expect(horizontal?.fillers).toEqual([{ left: 10, top: 345, width: 50, height: 15 }]);
    });

    it('should put the vertical scrollbar on the left and swap the inline insets in RTL', () => {
      const { vertical, horizontal } = resolveScrollbarProxyLayout(layoutInput({
        // Chromium and Firefox draw the bar on the left of an RTL scroll container.
        holder: holderBox({ x: 10, y: 5, viewX: 15 }),
        rtl: true,
        insets: { top: 30, bottom: 0, start: 50, end: 80 },
      }));

      expect(vertical?.proxy).toEqual({ left: 10, top: 35, width: 15, height: 310 });
      expect(vertical?.fillers).toEqual([{ left: 10, top: 5, width: 15, height: 30 }]);
      // The client box starts after the vertical gutter, and the frozen end columns are on its left.
      expect(horizontal?.proxy).toEqual({ left: 105, top: 345, width: 470, height: 15 });
      expect(horizontal?.fillers).toEqual([
        { left: 25, top: 345, width: 80, height: 15 },
        { left: 575, top: 345, width: 50, height: 15 },
      ]);
    });

    it('should follow the measured side of the vertical scrollbar, not the layout direction', () => {
      // An RTL grid whose browser keeps the bar on the right (Safari with a left-to-right system).
      const { vertical, horizontal } = resolveScrollbarProxyLayout(layoutInput({
        holder: holderBox({ x: 10, y: 5, viewX: 0 }),
        rtl: true,
        insets: { top: 30, bottom: 0, start: 50, end: 80 },
      }));

      expect(vertical?.proxy).toEqual({ left: 610, top: 35, width: 15, height: 310 });
      // The start insets are still on the right: the frozen end columns sit on the left.
      expect(horizontal?.proxy).toEqual({ left: 90, top: 345, width: 470, height: 15 });
      expect(horizontal?.fillers).toEqual([
        { left: 10, top: 345, width: 80, height: 15 },
        { left: 560, top: 345, width: 50, height: 15 },
      ]);
    });

    it('should leave an axis to the holder when the bands cover all of it', () => {
      const layout = resolveScrollbarProxyLayout(layoutInput({
        insets: { top: 200, bottom: 140, start: 400, end: 200 },
      }));

      expect(layout).toEqual({ vertical: null, horizontal: null });
    });

    it('should leave an axis to the holder when one band is longer than the client box', () => {
      const layout = resolveScrollbarProxyLayout(layoutInput({
        insets: { top: 400, bottom: 0, start: 700, end: 0 },
      }));

      expect(layout).toEqual({ vertical: null, horizontal: null });
    });

    it('should give the proxy no scroll range when the content fits in the client box', () => {
      const { vertical, horizontal } = resolveScrollbarProxyLayout(layoutInput({
        holder: holderBox({ contentWidth: 600, contentHeight: 300 }),
        insets: { top: 30, bottom: 0, start: 50, end: 0 },
      }));

      expect(vertical?.spacer).toBe(310);
      expect(horizontal?.spacer).toBe(550);
    });
  });

  describe('resolveScrollbarFrameClip', () => {
    it('should return nothing when the holder reserves no gutter', () => {
      expect(resolveScrollbarFrameClip(holderBox({ boxWidth: 600, boxHeight: 340 }))).toBeNull();
    });

    it('should clip to the right and bottom gutters when the vertical bar is on the right', () => {
      expect(resolveScrollbarFrameClip(holderBox())).toBe(
        'polygon(600px 0px, 615px 0px, 615px 355px, 0px 355px, 0px 340px, 600px 340px)'
      );
    });

    it('should clip to the left and bottom gutters when the vertical bar is on the left', () => {
      expect(resolveScrollbarFrameClip(holderBox({ viewX: 15 }))).toBe(
        'polygon(0px 0px, 15px 0px, 15px 340px, 615px 340px, 615px 355px, 0px 355px)'
      );
    });

    it('should clip to the vertical gutter alone when there is no horizontal one', () => {
      expect(resolveScrollbarFrameClip(holderBox({ boxHeight: 340 }))).toBe(
        'polygon(600px 0px, 615px 0px, 615px 340px, 0px 340px, 0px 340px, 600px 340px)'
      );
    });

    it('should clip to the horizontal gutter alone when there is no vertical one', () => {
      expect(resolveScrollbarFrameClip(holderBox({ boxWidth: 600 }))).toBe(
        'polygon(600px 0px, 600px 0px, 600px 355px, 0px 355px, 0px 340px, 600px 340px)'
      );
    });

    it('should not depend on where the holder sits in its offset parent', () => {
      expect(resolveScrollbarFrameClip(holderBox({ x: 10, y: 5 })))
        .toBe(resolveScrollbarFrameClip(holderBox()));
    });
  });

  describe('resolveScrollbarCorner', () => {
    it('should place the corner where the two gutters meet', () => {
      expect(resolveScrollbarCorner(holderBox({ x: 10, y: 5 })))
        .toEqual({ left: 610, top: 345, width: 15, height: 15 });
    });

    it('should place the corner on the left when the vertical bar is on the left', () => {
      expect(resolveScrollbarCorner(holderBox({ x: 10, y: 5, viewX: 15 })))
        .toEqual({ left: 10, top: 345, width: 15, height: 15 });
    });

    it('should return nothing unless the holder reserves both gutters', () => {
      expect(resolveScrollbarCorner(holderBox({ boxHeight: 340 }))).toBeNull();
      expect(resolveScrollbarCorner(holderBox({ boxWidth: 600 }))).toBeNull();
      expect(resolveScrollbarCorner(holderBox({ boxWidth: 600, boxHeight: 340 }))).toBeNull();
    });
  });

  describe('resolveOuterCorners', () => {
    const none = { topLeft: false, topRight: false, bottomRight: false, bottomLeft: false };

    it('should name the holder corners a box shares', () => {
      const holder = holderBox({ x: 10, y: 5 });

      // The strip beside the column headers, at the top of the right gutter.
      expect(resolveOuterCorners({ left: 610, top: 5, width: 15, height: 30 }, holder))
        .toEqual({ ...none, topRight: true });
      // The gutter corner.
      expect(resolveOuterCorners({ left: 610, top: 345, width: 15, height: 15 }, holder))
        .toEqual({ ...none, bottomRight: true });
      // The strip under the row headers, at the start of the bottom gutter.
      expect(resolveOuterCorners({ left: 10, top: 345, width: 50, height: 15 }, holder))
        .toEqual({ ...none, bottomLeft: true });
    });

    it('should name no corner for a box inside an edge', () => {
      expect(resolveOuterCorners({ left: 610, top: 35, width: 15, height: 310 }, holderBox({ x: 10, y: 5 })))
        .toEqual(none);
    });
  });

  describe('resolveProxyScrollbarColor', () => {
    it('should keep the holder\'s thumb and make the track transparent', () => {
      expect(resolveProxyScrollbarColor('rgb(163, 163, 163) rgb(247, 247, 249)'))
        .toBe('rgb(163, 163, 163) transparent');
      expect(resolveProxyScrollbarColor('red blue')).toBe('red transparent');
    });

    it('should split at the space between the two colors, not at one inside a color', () => {
      expect(resolveProxyScrollbarColor('color(srgb 0.5 0.5 0.5 / 0.4) rgba(0, 0, 0, 0.1)'))
        .toBe('color(srgb 0.5 0.5 0.5 / 0.4) transparent');
    });

    it('should keep a value that is not two colors', () => {
      expect(resolveProxyScrollbarColor('auto')).toBe('auto');
      expect(resolveProxyScrollbarColor('')).toBe('');
    });
  });
});

describe('ScrollbarProxies', () => {
  type Offset = 'scrollTop' | 'scrollLeft';

  /**
   * jsdom does not scroll: its `scrollTop` and `scrollLeft` read 0 and ignore writes. Each element the
   * module creates or scrolls therefore keeps its own offsets, clamped to a range a test can shorten
   * (a proxy whose spacer lags the holder's content), and counts the writes a script makes.
   */
  interface Scrollable {
    offsets: Record<Offset, number>;
    limits: Record<Offset, number>;
    writes: number;
  }

  const scrollables = new Map<Element, Scrollable>();
  const listeners: Array<[EventTarget, string, EventListener]> = [];
  let parent: HTMLElement;

  /**
   * Gives an element offsets of its own.
   *
   * @param {HTMLElement} element The element.
   * @returns {Scrollable}
   */
  function makeScrollable(element: HTMLElement): Scrollable {
    const state: Scrollable = {
      offsets: { scrollTop: 0, scrollLeft: 0 },
      limits: { scrollTop: Infinity, scrollLeft: Infinity },
      writes: 0,
    };

    (['scrollTop', 'scrollLeft'] as Offset[]).forEach((property) => {
      Object.defineProperty(element, property, {
        configurable: true,
        get: () => state.offsets[property],
        set: (value: number) => {
          state.writes += 1;
          state.offsets[property] = Math.max(0, Math.min(value, state.limits[property]));
        },
      });
    });
    scrollables.set(element, state);

    return state;
  }

  /**
   * Builds the module over a holder with 15px classic gutters and column and row headers, and runs the
   * first update, which creates the elements.
   *
   * @param {Partial<ScrollbarProxyCandidates>} candidates The axes the holder owns.
   * @param {object} direction The layout direction and where the browser draws the vertical bar.
   * @param {boolean} [direction.rtl] Whether the grid runs right to left.
   * @param {number} [direction.viewX] The holder's `clientLeft`: 15 when the bar is on the left.
   * @param {object} [direction.style] Overrides of the holder's computed style.
   * @returns {object} The module, the holder, the elements it created, and the geometry read count.
   */
  function createProxies(
    candidates: Partial<ScrollbarProxyCandidates> = {},
    { rtl = false, viewX = 0, style = {} }: { rtl?: boolean, viewX?: number, style?: object } = {},
  ) {
    const holder = document.createElement('div');
    const geometryReads = { count: 0 };
    const noteVerticalWrite = jest.fn();
    const own: Array<[EventTarget, string, EventListener]> = [];
    const remove = (entries: Array<[EventTarget, string, EventListener]>) => {
      entries.forEach(([target, type, listener]) => target.removeEventListener(type, listener));
    };
    const measure = (value: number) => () => {
      geometryReads.count += 1;

      return value;
    };

    parent.appendChild(holder);

    const deps = {
      rootDocument: document,
      geometryReader: {
        offsetLeft: measure(0),
        offsetTop: measure(0),
        offsetWidth: measure(615),
        offsetHeight: measure(355),
        clientWidth: measure(600),
        clientLeft: measure(viewX),
        clientHeight: measure(340),
        scrollWidth: measure(2000),
        scrollHeight: measure(10000),
        getComputedStyle: () => {
          geometryReads.count += 1;

          return {
            scrollbarWidth: 'auto',
            scrollbarColor: 'rgb(163, 163, 163) rgb(247, 247, 249)',
            borderRadius: '4px',
            borderTopLeftRadius: '4px',
            borderTopRightRadius: '4px',
            borderBottomRightRadius: '4px',
            borderBottomLeftRadius: '4px',
            ...style,
          };
        },
      },
      wtSettings: { getSetting: () => rtl },
      // The engine's modules share one listener context (`listeners`), as `EventManager` does.
      eventManager: {
        addEventListener: (target: EventTarget, type: string, listener: EventListener) => {
          target.addEventListener(type, listener);
          listeners.push([target, type, listener]);
          own.push([target, type, listener]);
        },
        destroy: () => {
          remove(listeners.splice(0));
        },
        destroyWithOwnEventsOnly: () => {
          remove(own.splice(0));
        },
      },
      getWtTable: () => ({ holder }),
      getCandidates: () => ({ vertical: true, horizontal: true, framed: true, ...candidates }),
      getInsets: () => ({ top: 30, bottom: 0, start: 50, end: 0 }),
      noteVerticalWrite,
    } as unknown as ScrollbarProxiesDeps;
    const proxies = new ScrollbarProxies(deps);

    proxies.update();

    const vertical = parent.querySelector<HTMLElement>('.htScrollbarProxy-vertical');

    return {
      proxies,
      holder,
      vertical,
      verticalState: vertical ? scrollables.get(vertical)! : null,
      geometryReads,
      noteVerticalWrite,
    };
  }

  /**
   * Fires a `scroll` event, as the browser does a frame after an offset changed.
   *
   * @param {EventTarget} target The element that scrolled.
   */
  function scrolled(target: EventTarget) {
    target.dispatchEvent(new Event('scroll'));
  }

  beforeEach(() => {
    parent = document.createElement('div');
    document.body.appendChild(parent);

    const createElement = document.createElement.bind(document);

    jest.spyOn(document, 'createElement').mockImplementation((tagName: string) => {
      const element = createElement(tagName);

      makeScrollable(element);

      return element;
    });
  });

  afterEach(() => {
    jest.restoreAllMocks();
    listeners.splice(0).forEach(([target, type, listener]) => target.removeEventListener(type, listener));
    scrollables.clear();
    parent.remove();
  });

  it('should create the proxies, their fillers and the frame after the holder', () => {
    const { holder, vertical } = createProxies();
    const classes = Array.from(parent.children).map(element => element.className);

    expect(parent.firstElementChild).toBe(holder);
    expect(classes.filter(name => name.startsWith('htScrollbarProxy ')).sort()).toEqual([
      'htScrollbarProxy htScrollbarProxy-horizontal',
      'htScrollbarProxy htScrollbarProxy-vertical',
    ]);
    expect(classes.filter(name => name === 'htScrollbarProxyFiller')).toHaveLength(4);
    expect(classes[classes.length - 1]).toBe('htScrollbarFrame');
    expect(vertical?.style.top).toBe('30px');
    expect(vertical?.style.height).toBe('310px');
    expect((vertical?.firstElementChild as HTMLElement).style.height).toBe(`${310 + 10000 - 340}px`);
  });

  it('should cover the gutter corner and round each piece where it meets the holder\'s outer corner', () => {
    createProxies();

    const corner = parent.querySelector<HTMLElement>('.htScrollbarCorner');
    const topFiller = Array.from(parent.querySelectorAll<HTMLElement>('.htScrollbarProxyFiller'))
      .find(filler => filler.style.top === '0px' && filler.style.left === '600px');

    expect(corner?.getAttribute('aria-hidden')).toBe('true');
    expect([corner?.style.left, corner?.style.top, corner?.style.width, corner?.style.height])
      .toEqual(['600px', '340px', '15px', '15px']);
    expect(corner?.style.borderBottomRightRadius).toBe('4px');
    expect(corner?.style.borderTopLeftRadius).toBe('');
    // The strip beside the column headers takes the holder's top-right rounding, and only that one.
    expect(topFiller?.style.borderTopRightRadius).toBe('4px');
    expect(topFiller?.style.borderBottomRightRadius).toBe('');
  });

  it('should give each proxy the holder\'s thumb on a transparent track', () => {
    createProxies();

    const colors = Array.from(parent.querySelectorAll<HTMLElement>('.htScrollbarProxy'))
      .map(proxy => proxy.style.scrollbarColor);

    expect(colors).toEqual(['rgb(163, 163, 163) transparent', 'rgb(163, 163, 163) transparent']);
  });

  it('should leave the proxy\'s scrollbar color unset when the engine has no scrollbar-color', () => {
    createProxies({}, { style: { scrollbarColor: undefined } });

    const proxies = Array.from(parent.querySelectorAll<HTMLElement>('.htScrollbarProxy'));

    expect(proxies.length).toBe(2);
    expect(proxies.map(proxy => proxy.style.scrollbarColor || '')).toEqual(['', '']);
  });

  it('should place the proxies and the frame on the left gutter of an RTL holder', () => {
    createProxies({}, { rtl: true, viewX: 15 });

    const horizontal = parent.querySelector<HTMLElement>('.htScrollbarProxy-horizontal');
    const frame = parent.querySelector<HTMLElement>('.htScrollbarFrame');

    expect(parent.querySelector<HTMLElement>('.htScrollbarProxy-vertical')?.style.left).toBe('0px');
    // The row headers (the start inset) are on the right in RTL, so the bar starts at the client box.
    expect(horizontal?.style.left).toBe('15px');
    expect(horizontal?.style.width).toBe('550px');
    expect(frame?.style.clipPath).toBe('polygon(0px 0px, 15px 0px, 15px 340px, 615px 340px, 615px 355px, 0px 355px)');
  });

  it('should copy a scroll of the holder into the proxy', () => {
    const { holder, vertical } = createProxies();

    holder.scrollTop = 500;
    scrolled(holder);

    expect(vertical?.scrollTop).toBe(500);
  });

  it('should copy a user scroll of the proxy into the holder', () => {
    const { holder, vertical } = createProxies();

    vertical!.scrollTop = 300;
    scrolled(vertical!);

    expect(holder.scrollTop).toBe(300);
  });

  it('should report the vertical offset it copied into the holder as the engine\'s own write', () => {
    const { vertical, noteVerticalWrite } = createProxies();

    vertical!.scrollTop = 300;
    scrolled(vertical!);

    expect(noteVerticalWrite).toHaveBeenCalledTimes(1);

    scrolled(vertical!);

    expect(noteVerticalWrite).toHaveBeenCalledTimes(1);
  });

  it('should not copy the holder\'s echo of a proxy scroll back into a proxy that has moved on', () => {
    const { holder, vertical, verticalState } = createProxies();

    vertical!.scrollTop = 100;
    scrolled(vertical!);
    // The user keeps scrolling the proxy before the holder's scroll event for the first copy arrives.
    vertical!.scrollTop = 200;

    const writes = verticalState!.writes;

    scrolled(holder);

    expect(vertical?.scrollTop).toBe(200);
    expect(verticalState?.writes).toBe(writes);

    scrolled(vertical!);

    expect(holder.scrollTop).toBe(200);
  });

  it('should copy the holder back into the proxy when it returns to an offset the proxy once wrote', () => {
    const { holder, vertical } = createProxies();

    // The user drags the thumb to 300; the holder's scroll event for that copy is its echo.
    vertical!.scrollTop = 300;
    scrolled(vertical!);
    scrolled(holder);
    // Then the grid scrolls away (a wheel notch) and back to the same offset.
    holder.scrollTop = 400;
    scrolled(holder);

    expect(vertical?.scrollTop).toBe(400);

    holder.scrollTop = 300;
    scrolled(holder);

    expect(vertical?.scrollTop).toBe(300);
  });

  it('should not read a copy the proxy clamped as a user scroll that pulls the grid back', () => {
    const { holder, vertical, verticalState } = createProxies();

    // Rows were added: the holder can scroll further than the proxy until the next layout.
    verticalState!.limits.scrollTop = 1000;
    holder.scrollTop = 5000;
    scrolled(holder);

    expect(vertical?.scrollTop).toBe(1000);

    scrolled(vertical!);

    expect(holder.scrollTop).toBe(5000);
  });

  it('should write nothing into a held proxy, and bring it in line with the holder on release', () => {
    const { holder, vertical, verticalState } = createProxies();

    vertical!.dispatchEvent(new MouseEvent('pointerdown', { button: 0 }));

    const writes = verticalState!.writes;

    holder.scrollTop = 800;
    scrolled(holder);

    expect(vertical?.scrollTop).toBe(0);
    expect(verticalState?.writes).toBe(writes);

    document.dispatchEvent(new Event('pointerup'));

    expect(vertical?.scrollTop).toBe(800);
  });

  it('should keep the last thumb move of a drag whose scroll event has not arrived at release', () => {
    const { holder, vertical } = createProxies();

    vertical!.dispatchEvent(new MouseEvent('pointerdown', { button: 0 }));
    vertical!.scrollTop = 200;
    scrolled(vertical!);
    // The thumb moves once more and the pointer is released before that scroll event is dispatched.
    vertical!.scrollTop = 500;
    document.dispatchEvent(new Event('pointerup'));

    expect(holder.scrollTop).toBe(500);
    expect(vertical?.scrollTop).toBe(500);
  });

  it('should not treat a press of another mouse button on a proxy as a drag', () => {
    const { holder, vertical } = createProxies();

    // A right-click whose release a native context menu takes: no pointerup reaches the document.
    vertical!.dispatchEvent(new MouseEvent('pointerdown', { button: 2 }));
    holder.scrollTop = 700;
    scrolled(holder);

    expect(vertical?.scrollTop).toBe(700);
  });

  it('should hide an axis that no longer needs a proxy, and stop copying into it', () => {
    const candidates = { vertical: true };
    const { proxies, holder, vertical, verticalState } = createProxies(candidates);

    candidates.vertical = false;
    proxies.update();

    const writes = verticalState!.writes;

    holder.scrollTop = 400;
    scrolled(holder);

    expect(vertical?.style.display).toBe('none');
    expect(verticalState?.writes).toBe(writes);
  });

  it('should tell its proxies from other elements', () => {
    const { proxies, holder, vertical } = createProxies();

    expect(proxies.isProxy(vertical)).toBe(true);
    expect(proxies.isProxy(parent.querySelector('.htScrollbarProxy-horizontal'))).toBe(true);
    expect(proxies.isProxy(parent.querySelector('.htScrollbarProxyFiller'))).toBe(false);
    expect(proxies.isProxy(holder)).toBe(false);
    expect(proxies.isProxy(null)).toBe(false);
  });

  it('should read no geometry for a grid whose holder scrolls neither axis', () => {
    const { geometryReads } = createProxies({ vertical: false, horizontal: false, framed: false });

    expect(geometryReads.count).toBe(0);
    expect(parent.children).toHaveLength(1);
  });

  it('should leave the other engine modules\' listeners in place when destroyed', () => {
    const { proxies } = createProxies();
    const neighbor = jest.fn();

    // Another module's listener, registered in the same context.
    document.addEventListener('click', neighbor);
    listeners.push([document, 'click', neighbor]);
    proxies.destroy();
    document.dispatchEvent(new Event('click'));

    expect(neighbor).toHaveBeenCalledTimes(1);
  });

  it('should remove every element it added, and its listeners, when destroyed', () => {
    const { proxies, holder, vertical, verticalState } = createProxies();

    proxies.destroy();

    const writes = verticalState!.writes;

    holder.scrollTop = 600;
    scrolled(holder);

    expect(Array.from(parent.children)).toEqual([holder]);
    expect(verticalState?.writes).toBe(writes);
    expect(vertical?.isConnected).toBe(false);
  });
});
