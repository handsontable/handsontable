import Handsontable from 'handsontable/base';
import { TEST_LICENSE_KEY } from '../../../test/helpers/licenseKey';

/**
 * The root wrapper's edge slots (pagination bar, sheets bar, license notification) share their box
 * with the grid, and two things reserve room for them (DEV-2848): core subtracts them from a pixel
 * `height` it writes on the root, and the engine subtracts the slots the vertical axis owner
 * CONTAINS through the `layoutReservedHeight` setting `TableView` answers. jsdom lays nothing out,
 * so the slot heights are stubbed per slot class.
 */
describe('Layout slot height reservation', () => {
  const originalOffsetHeight = Object.getOwnPropertyDescriptor(HTMLElement.prototype, 'offsetHeight');
  let slotHeights;
  let container;
  let core;

  beforeEach(() => {
    slotHeights = { 'ht-slot-top': 0, 'ht-slot-bottom': 0 };

    Object.defineProperty(HTMLElement.prototype, 'offsetHeight', {
      configurable: true,
      get() {
        const slotClass = Object.keys(slotHeights).find(className => this.classList.contains(className));

        return slotClass ? slotHeights[slotClass] : 0;
      },
    });

    container = document.createElement('div');
    document.body.appendChild(container);
  });

  afterEach(() => {
    core?.destroy();
    core = null;
    container.remove();
    Object.defineProperty(HTMLElement.prototype, 'offsetHeight', originalOffsetHeight);
  });

  /**
   * Builds a ROOT grid in the shared container. The facade (not a bare `Core`) is what stamps the
   * root-instance symbol, and only a root instance owns the wrapper and its slots.
   *
   * @param {object} settings Grid settings.
   * @returns {Handsontable}
   */
  function createGrid(settings) {
    core = new Handsontable(container, {
      data: [['a']],
      licenseKey: TEST_LICENSE_KEY,
      ...settings,
    });

    return core;
  }

  describe('the pixel `height` written on the root', () => {
    it('should subtract both edge slots from a numeric height', () => {
      slotHeights['ht-slot-top'] = 21;
      slotHeights['ht-slot-bottom'] = 38;

      createGrid({ height: 400 });

      expect(core.rootElement.style.height).toBe('calc(400px - 59px)');
      // `core/rootSize.ts` writes the longhands; jsdom does not fold them into the shorthand.
      expect(core.rootElement.style.overflowX).toBe('clip');
      expect(core.rootElement.style.overflowY).toBe('clip');
    });

    it('should subtract the slots from a `px` string height', () => {
      slotHeights['ht-slot-bottom'] = 38;

      createGrid({ height: '400px' });

      expect(core.rootElement.style.height).toBe('calc(400px - 38px)');
    });

    it('should write the plain height when the slots are empty', () => {
      createGrid({ height: 400 });

      expect(core.rootElement.style.height).toBe('400px');
    });

    it('should leave a relative or keyword height to the browser', () => {
      slotHeights['ht-slot-bottom'] = 38;

      createGrid({ height: '100%' });
      expect(core.rootElement.style.height).toBe('100%');

      core.updateSettings({ height: 'auto' });
      expect(core.rootElement.style.height).toBe('auto');
    });

    it('should re-apply the last readable height when a slot resizes after an ignored update', () => {
      const originalResizeObserver = window.ResizeObserver;
      const warnSpy = jest.spyOn(console, 'warn').mockImplementation(() => {});
      const observers = [];

      // The shared stub cannot deliver, so this one records each observer and what it watches.
      window.ResizeObserver = class {
        constructor(callback) {
          this.callback = callback;
          this.targets = [];
          observers.push(this);
        }

        observe(target) {
          this.targets.push(target);
        }

        unobserve() {}

        disconnect() {}
      };

      try {
        createGrid({ height: 400 });
        core.updateSettings({ height: 'abc' });
        slotHeights['ht-slot-bottom'] = 38;

        observers
          .filter(observer => observer.targets.includes(core.rootSlotBottomElement))
          .forEach(observer => observer.callback([]));

        expect(observers.some(observer => observer.targets.includes(core.rootSlotBottomElement))).toBe(true);
        expect(core.rootElement.style.height).toBe('calc(400px - 38px)');
      } finally {
        window.ResizeObserver = originalResizeObserver;
        warnSpy.mockRestore();
      }
    });

    it('should re-apply the reservation on `updateSettings` with the current slot height', () => {
      createGrid({ height: 400 });
      slotHeights['ht-slot-bottom'] = 59;

      core.updateSettings({ height: 400 });

      expect(core.rootElement.style.height).toBe('calc(400px - 59px)');
    });
  });

  describe('the `layoutReservedHeight` engine setting', () => {
    /**
     * Asks the engine setting the way the viewport and the master table do.
     *
     * @param {HTMLElement} owner The vertical axis owner.
     * @returns {number}
     */
    function reservedHeightFor(owner) {
      return core.view._wt.wtSettings.getSetting('layoutReservedHeight', owner);
    }

    it('should count both slots when the owner contains the wrapper', () => {
      slotHeights['ht-slot-top'] = 21;
      slotHeights['ht-slot-bottom'] = 38;
      createGrid({});

      expect(reservedHeightFor(container)).toBe(59);
    });

    it('should count only the top slot when only it holds content', () => {
      // Every e2e layout fills the bottom slot only; dropping the top slot from the sum would keep
      // them green.
      slotHeights['ht-slot-top'] = 21;
      createGrid({});

      expect(reservedHeightFor(container)).toBe(21);
    });

    it('should reserve nothing for an owner that contains no slot (the root element)', () => {
      slotHeights['ht-slot-bottom'] = 38;
      createGrid({});

      expect(reservedHeightFor(core.rootElement)).toBe(0);
    });

    it('should memoize per owner within a render and drop the memo on the next one', () => {
      slotHeights['ht-slot-bottom'] = 38;
      createGrid({});

      expect(reservedHeightFor(container)).toBe(38);

      slotHeights['ht-slot-bottom'] = 59;

      // Same owner, same render: the memo answers.
      expect(reservedHeightFor(container)).toBe(38);
      // Another owner is measured fresh.
      expect(reservedHeightFor(core.rootElement)).toBe(0);

      core.render();

      expect(reservedHeightFor(container)).toBe(59);
    });
  });
});

describe('Side slot teardown', () => {
  let container;

  beforeEach(() => {
    container = document.createElement('div');
    document.body.appendChild(container);
  });

  afterEach(() => {
    jest.useRealTimers();
    jest.restoreAllMocks();
    container.remove();
  });

  /**
   * Builds a ROOT grid with one panel registered in each side slot.
   *
   * @returns {Handsontable}
   */
  function createGridWithPanels() {
    const hot = new Handsontable(container, {
      data: [['a']],
      licenseKey: TEST_LICENSE_KEY,
    });

    hot.getLayoutManager().register('nav', document.createElement('div'), { side: 'start' });
    hot.getLayoutManager().register('details', document.createElement('div'), { side: 'end' });

    return hot;
  }

  it('should schedule a side slot pass when a panel registers on a live grid (control)', () => {
    const hot = new Handsontable(container, {
      data: [['a']],
      licenseKey: TEST_LICENSE_KEY,
    });
    const registerTimeoutSpy = jest.spyOn(hot, '_registerTimeout');

    hot.getLayoutManager().register('nav', document.createElement('div'), { side: 'start' });

    expect(registerTimeoutSpy).toHaveBeenCalledTimes(1);

    hot.destroy();
  });

  it('should schedule no side slot pass and construct no ResizeObserver while destroying', () => {
    jest.useFakeTimers();

    const hot = createGridWithPanels();

    jest.runOnlyPendingTimers();

    const registerTimeoutSpy = jest.spyOn(hot, '_registerTimeout');

    hot.getLayoutManager().unregister('details', 'end');

    expect(registerTimeoutSpy).toHaveBeenCalledTimes(1);

    jest.runOnlyPendingTimers();
    registerTimeoutSpy.mockClear();

    const resizeObserverSpy = jest.spyOn(hot.rootWindow, 'ResizeObserver');

    hot.destroy();

    expect(registerTimeoutSpy).not.toHaveBeenCalled();
    expect(resizeObserverSpy).not.toHaveBeenCalled();
  });
});

describe('Side slot width pass', () => {
  const originalOffsetWidth = Object.getOwnPropertyDescriptor(HTMLElement.prototype, 'offsetWidth');
  let widths;
  let container;
  let hot;

  beforeEach(() => {
    jest.useFakeTimers();
    widths = { 'ht-slot-start': 0, 'ht-slot-end': 0, 'ht-root-wrapper': 0 };

    Object.defineProperty(HTMLElement.prototype, 'offsetWidth', {
      configurable: true,
      get() {
        const key = Object.keys(widths).find(className => this.classList.contains(className));

        return key ? widths[key] : 0;
      },
    });

    container = document.createElement('div');
    document.body.appendChild(container);
  });

  afterEach(() => {
    hot?.destroy();
    hot = null;
    jest.useRealTimers();
    container.remove();
    Object.defineProperty(HTMLElement.prototype, 'offsetWidth', originalOffsetWidth);
  });

  /**
   * Builds a ROOT grid whose `width` is a function counting its calls.
   *
   * @returns {Function} Returns how many times the `width` function ran.
   */
  function createGridWithWidthFunction() {
    let calls = 0;

    hot = new Handsontable(container, {
      data: [['a']],
      licenseKey: TEST_LICENSE_KEY,
      width: () => {
        calls += 1;

        return 600;
      },
    });
    jest.runOnlyPendingTimers();

    return () => calls;
  }

  it('should run a function `width` once when a panel registers and keeps its width', () => {
    const widthCalls = createGridWithWidthFunction();
    const callsBefore = widthCalls();

    widths['ht-slot-end'] = 200;
    hot.getLayoutManager().register('details', document.createElement('div'), { side: 'end' });
    jest.runOnlyPendingTimers();

    expect(widthCalls() - callsBefore).toBe(1);
    expect(hot.rootElement.style.width.replace(/\s+/g, '')).toBe('calc(600px-200px)');
  });

  it('should run it once more when the panel width changes before the scheduled pass', () => {
    const widthCalls = createGridWithWidthFunction();
    const callsBefore = widthCalls();

    widths['ht-slot-end'] = 200;
    hot.getLayoutManager().register('details', document.createElement('div'), { side: 'end' });
    widths['ht-slot-end'] = 240;
    jest.runOnlyPendingTimers();

    expect(widthCalls() - callsBefore).toBe(2);
    expect(hot.rootElement.style.width.replace(/\s+/g, '')).toBe('calc(600px-240px)');
  });

  it('should keep the top and bottom slots at a zero-width grid when the side panels take the whole `width`', () => {
    const warnSpy = jest.spyOn(console, 'warn').mockImplementation(() => {});

    hot = new Handsontable(container, {
      data: [['a']],
      licenseKey: TEST_LICENSE_KEY,
      width: 600,
    });
    widths['ht-root-wrapper'] = 1368;
    widths['ht-slot-start'] = 400;
    widths['ht-slot-end'] = 400;
    hot.getLayoutManager().register('nav', document.createElement('div'), { side: 'start' });
    hot.getLayoutManager().register('details', document.createElement('div'), { side: 'end' });
    jest.runOnlyPendingTimers();

    expect(hot.rootSlotTopElement.style.width).toBe('0px');
    expect(hot.rootSlotBottomElement.style.width).toBe('0px');
    expect(warnSpy).toHaveBeenCalledWith(expect.stringContaining('take up the whole `width`'));

    warnSpy.mockRestore();
  });

  it('should give the top and bottom slots the wrapper width for a zero-width grid without side panels (control)', () => {
    hot = new Handsontable(container, {
      data: [['a']],
      licenseKey: TEST_LICENSE_KEY,
      width: 600,
    });
    widths['ht-root-wrapper'] = 1368;
    hot.render();

    expect(hot.rootSlotTopElement.style.width).toBe('1368px');
    expect(hot.rootSlotBottomElement.style.width).toBe('1368px');
  });
});

describe('Edge slot width under a grid replacement', () => {
  const originalOffsetWidth = Object.getOwnPropertyDescriptor(HTMLElement.prototype, 'offsetWidth');
  let widths;
  let container;
  let hot;
  let replacement;

  beforeEach(() => {
    jest.useFakeTimers();
    widths = { 'ht-slot-start': 0, 'ht-slot-end': 0, 'ht-root-wrapper': 0 };

    Object.defineProperty(HTMLElement.prototype, 'offsetWidth', {
      configurable: true,
      get() {
        const key = Object.keys(widths).find(className => this.classList.contains(className));

        return key ? widths[key] : 0;
      },
    });

    container = document.createElement('div');
    document.body.appendChild(container);
    hot = new Handsontable(container, {
      data: [['a']],
      licenseKey: TEST_LICENSE_KEY,
      width: 600,
    });
    widths['ht-root-wrapper'] = 1368;
    hot.render();
    replacement = document.createElement('div');
    hot.getLayoutManager().registerGridReplacement('view', replacement);
  });

  afterEach(() => {
    hot?.destroy();
    hot = null;
    jest.useRealTimers();
    container.remove();
    Object.defineProperty(HTMLElement.prototype, 'offsetWidth', originalOffsetWidth);
  });

  it('should keep the measured width while a replacement is only registered (control)', () => {
    expect(hot.rootSlotTopElement.style.width).toBe('1368px');
    expect(hot.rootSlotBottomElement.style.width).toBe('1368px');
  });

  it('should drop the inline width of the top and bottom slots when a replacement is shown', () => {
    hot.getLayoutManager().showGridReplacement('view');

    expect(hot.rootSlotTopElement.style.width).toBe('');
    expect(hot.rootSlotBottomElement.style.width).toBe('');
  });

  it('should not size the slots from the hidden table when the grid renders under a replacement', () => {
    hot.getLayoutManager().showGridReplacement('view');
    // With a side panel the zero workspace of a hidden table would be written as `0px`.
    widths['ht-slot-end'] = 280;
    hot.getLayoutManager().register('details', document.createElement('div'), { side: 'end' });
    jest.runOnlyPendingTimers();
    hot.render();

    expect(hot.rootSlotTopElement.style.width).toBe('');
    expect(hot.rootSlotBottomElement.style.width).toBe('');
  });

  it('should size the slots from the table again when the replacement is hidden', () => {
    hot.getLayoutManager().showGridReplacement('view');
    widths['ht-root-wrapper'] = 900;
    hot.getLayoutManager().hideGridReplacement('view');

    expect(hot.rootSlotTopElement.style.width).toBe('900px');
    expect(hot.rootSlotBottomElement.style.width).toBe('900px');
  });

  it('should size the slots from the table again when the shown replacement is unregistered', () => {
    hot.getLayoutManager().showGridReplacement('view');
    hot.getLayoutManager().unregisterGridReplacement('view');

    expect(hot.rootSlotTopElement.style.width).toBe('1368px');
    expect(hot.rootSlotBottomElement.style.width).toBe('1368px');
  });

  it('should not throw when the grid is destroyed while a replacement is shown', () => {
    hot.getLayoutManager().showGridReplacement('view');

    expect(() => {
      hot.destroy();
      hot = null;
    }).not.toThrow();
  });
});
