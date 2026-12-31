import Handsontable from 'handsontable/base';
import { registerPlugin, AutoColumnSize, AutoRowSize } from 'handsontable/plugins';
import { TEST_LICENSE_KEY } from '../../../test/helpers/licenseKey';
import type { HotInstance } from '../types';

registerPlugin(AutoColumnSize);
registerPlugin(AutoRowSize);

/**
 * Stands in for a framework wrapper: its renderer cannot fill a measured cell, and asks for the content instead.
 */
class FakeFiller {
  /**
   * The measured cells without their content.
   */
  requests: Array<{ TD: HTMLElement, content: string }> = [];
  /**
   * Whether `commit()` ran for each call the grid made, in order.
   */
  calls: string[] = [];
  /**
   * Runs inside `commit()`, as an effect of the content would.
   */
  onCommit = () => {};
  /**
   * `false` when the framework renders nothing, as React does while it runs an effect.
   */
  canRender = true;

  renderer = (instance: unknown, TD: HTMLElement, row: number, col: number, prop: unknown, value: unknown) => {
    TD.textContent = '';

    if (TD.hasAttribute('ghost-table')) {
      this.requests.push({ TD, content: String(value) });
    }
  };

  hasRequests() {
    return this.requests.length > 0;
  }

  invalidate() {
    this.calls.push('invalidate');
  }

  commit() {
    this.calls.push('commit');

    if (!this.canRender) {
      return false;
    }

    this.requests.forEach(({ TD, content }) => {
      TD.textContent = content;
    });
    this.requests = [];
    this.onCommit();

    return true;
  }

  discard() {
    this.calls.push('discard');
    this.requests = [];
  }
}

/**
 * Builds a visible grid whose cells are as wide and as tall as ten times their text length.
 *
 * @param {object} settings Settings merged over the defaults.
 * @param {FakeFiller} [filler] The filler set before the grid measures.
 * @returns {object} The grid.
 */
function buildGrid(settings: Record<string, unknown>, filler?: FakeFiller) {
  const container = document.createElement('div');

  document.body.appendChild(container);

  const hot = new Handsontable(container, {
    data: [['aaaaaaaaaa', 'b'], ['cccc', 'd'], ['eeeeee', 'f']],
    licenseKey: TEST_LICENSE_KEY,
    ...(filler ? { renderer: filler.renderer } : {}),
    // The filler has to be in place before the plugins measure, which they do on `init`.
    beforeInit(this: HotInstance) {
      if (filler) {
        this._getGhostCells().setFiller(filler);
      }
    },
    afterInit(this: HotInstance) {
      jest.spyOn(this.view, 'isVisible').mockReturnValue(true);
    },
    ...settings,
  });

  return hot as unknown as HotInstance;
}

/**
 * Waits for the pass scheduled in a microtask.
 */
async function nextMicrotasks() {
  await Promise.resolve();
  await Promise.resolve();
}

describe('GhostCells', () => {
  let hot: HotInstance;

  beforeEach(() => {
    const measure = function(this: HTMLElement) {
      const size = (this.textContent ?? '').length * 10;

      return { width: size, height: size, top: 0, left: 0, right: size, bottom: size, x: 0, y: 0 } as DOMRect;
    };

    jest.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockImplementation(measure);
    jest.spyOn(HTMLElement.prototype, 'offsetParent', 'get').mockImplementation(function(this: HTMLElement) {
      return this.parentElement;
    });
  });

  afterEach(() => {
    if (!hot.isDestroyed) {
      hot.destroy();
    }
    jest.restoreAllMocks();
    document.body.innerHTML = '';
  });

  it('should do nothing without a filler', async() => {
    hot = buildGrid({ autoColumnSize: true });

    const render = jest.spyOn(hot, 'render');

    hot.render();
    render.mockClear();
    await nextMicrotasks();

    expect(hot._getGhostCells().hasRequests()).toBe(false);
    expect(hot._getGhostCells().hasDeferredColumns()).toBe(false);
    expect(render).not.toHaveBeenCalled();
  });

  it('should measure a column again, with its content, one microtask after a measurement that had none', async() => {
    const filler = new FakeFiller();

    hot = buildGrid({ autoColumnSize: true }, filler);

    const autoColumnSize = hot.getPlugin('autoColumnSize');

    expect(filler.calls).not.toContain('commit');
    expect(hot._getGhostCells().hasDeferredColumns()).toBe(true);

    const provisionalWidth = autoColumnSize.columnWidthsMap.getValueAtIndex<number>(0);

    await nextMicrotasks();

    // The render that draws the new width may commit too, and must not defer the columns again.
    expect(filler.calls.slice(filler.calls.indexOf('commit'))).not.toContain('discard');
    expect(autoColumnSize.columnWidthsMap.getValueAtIndex<number>(0)).toBeGreaterThan(provisionalWidth);
    expect(hot._getGhostCells().hasDeferredColumns()).toBe(false);

    filler.calls = [];
    await nextMicrotasks();

    expect(filler.calls).toEqual([]);
  });

  it('should keep the known height of a row until the row is measured with its content', async() => {
    const filler = new FakeFiller();

    hot = buildGrid({ autoColumnSize: false, autoRowSize: true }, filler);
    await nextMicrotasks();

    const { rowHeightsMap } = hot.getPlugin('autoRowSize');
    const height = rowHeightsMap.getValueAtIndex<number>(0);

    // The positive control: the height came from the content.
    expect(height).toBeGreaterThanOrEqual(100);

    filler.calls = [];
    hot.getPlugin('autoRowSize').calculateRowsHeight(0, undefined, true);

    expect(filler.calls).toEqual(['discard']);
    expect(rowHeightsMap.getValueAtIndex(0)).toBe(height);

    await nextMicrotasks();

    expect(filler.calls).toEqual(['discard', 'commit']);
    expect(rowHeightsMap.getValueAtIndex(0)).toBe(height);
  });

  it('should not narrow a column until it is measured with its content', async() => {
    const filler = new FakeFiller();

    hot = buildGrid({ autoColumnSize: true }, filler);
    await nextMicrotasks();

    const { columnWidthsMap } = hot.getPlugin('autoColumnSize');
    const width = columnWidthsMap.getValueAtIndex<number>(0);

    hot.setDataAtCell(0, 0, 'aa');

    expect(columnWidthsMap.getValueAtIndex(0)).toBe(width);

    await nextMicrotasks();

    // The longest text is now the six letters of the last row.
    expect(columnWidthsMap.getValueAtIndex(0)).toBeLessThan(width);
  });

  it('should commit at once for a column resize handle that is double-clicked', async() => {
    const filler = new FakeFiller();

    hot = buildGrid({ autoColumnSize: true }, filler);
    await nextMicrotasks();
    filler.calls = [];

    hot.runHooks('beforeColumnResize', 50, 0, true);

    expect(filler.calls).toEqual(['commit']);
  });

  it('should defer a measurement that the content starts while it is committed', async() => {
    const filler = new FakeFiller();

    hot = buildGrid({ autoColumnSize: true }, filler);

    filler.onCommit = () => {
      filler.onCommit = () => {};
      hot.getPlugin('autoColumnSize').recalculateAllColumnsWidth();
    };
    filler.calls = [];
    await nextMicrotasks();
    await nextMicrotasks();

    expect(filler.calls.filter(call => call !== 'invalidate').slice(0, 2)).toEqual(['commit', 'discard']);
    expect(filler.calls).toContain('commit');
    expect(hot._getGhostCells().hasDeferredColumns()).toBe(false);
    expect(hot.getPlugin('autoColumnSize').columnWidthsMap.getValueAtIndex(0)).toBeGreaterThanOrEqual(100);
  });

  it('should stop when the content destroys the grid while it is committed', async() => {
    const filler = new FakeFiller();

    hot = buildGrid({ autoColumnSize: true, autoRowSize: true }, filler);
    filler.onCommit = () => hot.destroy();

    await nextMicrotasks();

    expect(hot.isDestroyed).toBe(true);
    expect(filler.calls.filter(call => call === 'commit')).toHaveLength(1);
  });

  it('should stop when the content destroys the grid while the rows are measured', async() => {
    const filler = new FakeFiller();

    hot = buildGrid({ autoColumnSize: false, autoRowSize: true }, filler);

    const errors: unknown[] = [];
    const queueMicrotask = window.queueMicrotask;

    await nextMicrotasks();
    jest.spyOn(window, 'queueMicrotask').mockImplementation(callback => queueMicrotask(() => {
      try {
        callback();
      } catch (error) {
        errors.push(error);
      }
    }));
    filler.onCommit = () => hot.destroy();
    hot.setDataAtCell(0, 0, 'changed');
    await nextMicrotasks();

    expect(hot.isDestroyed).toBe(true);
    expect(errors).toEqual([]);
  });

  it('should defer again when the framework renders nothing', async() => {
    const filler = new FakeFiller();

    hot = buildGrid({ autoColumnSize: true }, filler);
    await nextMicrotasks();

    const { columnWidthsMap } = hot.getPlugin('autoColumnSize');
    const width = columnWidthsMap.getValueAtIndex<number>(0);

    filler.canRender = false;
    hot.setDataAtCell(0, 0, 'aa');
    await Promise.resolve();

    expect(hot._getGhostCells().hasDeferredColumns()).toBe(true);
    expect(columnWidthsMap.getValueAtIndex(0)).toBe(width);

    filler.canRender = true;
    await nextMicrotasks();

    expect(hot._getGhostCells().hasDeferredColumns()).toBe(false);
    expect(columnWidthsMap.getValueAtIndex(0)).toBeLessThan(width);
  });

  it('should measure everything again on request', async() => {
    const filler = new FakeFiller();

    hot = buildGrid({ autoColumnSize: true, autoRowSize: true }, filler);
    await nextMicrotasks();

    const columns = jest.spyOn(hot.getPlugin('autoColumnSize'), 'remeasureContent');
    const rows = jest.spyOn(hot.getPlugin('autoRowSize'), 'remeasureContent');

    hot._getGhostCells().remeasureAll();
    hot._getGhostCells().remeasureAll();
    await nextMicrotasks();

    expect(columns).toHaveBeenCalledTimes(1);
    expect(rows).toHaveBeenCalledTimes(1);
    expect(columns.mock.invocationCallOrder[0]).toBeLessThan(rows.mock.invocationCallOrder[0]);
  });

  it('should slow down passes that each cause the next one, and still run the last', async() => {
    const filler = new FakeFiller();

    hot = buildGrid({ autoColumnSize: true }, filler);
    await nextMicrotasks();

    const remeasure = jest.spyOn(hot.getPlugin('autoColumnSize'), 'remeasureContent')
      .mockImplementation(() => hot._getGhostCells().remeasureAll());
    const registerTimeout = jest.spyOn(hot, '_registerTimeout').mockImplementation(() => 0);

    hot._getGhostCells().remeasureAll();

    for (let i = 0; i < 50; i++) {
      await Promise.resolve();
    }

    const immediatePasses = remeasure.mock.calls.length;

    expect(immediatePasses).toBeGreaterThan(1);
    expect(immediatePasses).toBeLessThanOrEqual(10);
    expect(registerTimeout).toHaveBeenCalledTimes(1);

    const [runLastPass, delay] = registerTimeout.mock.calls[0] as [() => void, number];

    remeasure.mockImplementation(() => {});
    runLastPass();

    expect(delay).toBe(1000);
    expect(remeasure).toHaveBeenCalledTimes(immediatePasses + 1);
  });

  it('should drop the kept content for a recalculation, and keep it for a render and a column resize', async() => {
    const filler = new FakeFiller();

    hot = buildGrid({ autoColumnSize: true, autoRowSize: true }, filler);
    await nextMicrotasks();
    filler.calls = [];
    hot.render();

    const registerTimeout = jest.spyOn(hot, '_registerTimeout');

    hot.runHooks('beforeColumnResize', 50, 0, false);

    const [recalculateRows] = registerTimeout.mock.calls[0] as [() => void];

    recalculateRows();
    await nextMicrotasks();

    expect(filler.calls).not.toContain('invalidate');

    hot.getPlugin('autoColumnSize').recalculateAllColumnsWidth();
    hot.getPlugin('autoRowSize').recalculateAllRowsHeight();

    expect(filler.calls.filter(call => call === 'invalidate')).toHaveLength(2);
  });

  it('should keep the work while the grid is hidden, and do it when the grid is shown at the same size', async() => {
    const filler = new FakeFiller();

    hot = buildGrid({ autoColumnSize: true }, filler);
    (hot.view.isVisible as jest.Mock).mockReturnValue(false);
    await nextMicrotasks();

    expect(filler.calls).not.toContain('commit');
    expect(hot._getGhostCells().hasDeferredColumns()).toBe(true);

    (hot.view.isVisible as jest.Mock).mockReturnValue(true);
    hot._getGhostCells().resume();
    await nextMicrotasks();

    expect(filler.calls).toContain('commit');
    expect(hot._getGhostCells().hasDeferredColumns()).toBe(false);
  });
});
