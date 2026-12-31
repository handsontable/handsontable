import Handsontable from 'handsontable/base';
import { registerPlugin, AutoRowSize, StretchColumns, TrimRows } from 'handsontable/plugins';
import { TEST_LICENSE_KEY } from '../../../../test/helpers/licenseKey';

registerPlugin(AutoRowSize);

/**
 * Builds a grid with AutoRowSize on.
 *
 * @param {object} settings Settings merged over the defaults.
 * @returns {object} The Handsontable instance.
 */
function buildGrid(settings: Record<string, unknown> = {}) {
  return new Handsontable(document.createElement('div'), {
    data: [['a'], ['b'], ['c']],
    autoRowSize: true,
    licenseKey: TEST_LICENSE_KEY,
    ...settings,
  });
}

/**
 * Builds a grid with AutoRowSize on in the given container.
 *
 * @param {HTMLElement} container The container of the grid.
 * @param {object} settings Settings merged over the defaults.
 * @returns {object} The Handsontable instance.
 */
function buildGridIn(container: HTMLElement, settings: Record<string, unknown>) {
  return new Handsontable(container, { autoRowSize: true, licenseKey: TEST_LICENSE_KEY, ...settings });
}

describe('AutoRowSize and the rowHeights option', () => {
  it('should stay enabled when `rowHeights` is set', () => {
    // The documentation used to claim `rowHeights` disables this plugin, mirroring what `colWidths`
    // does to AutoColumnSize. It never did, and it must not start: a row shorter than its content
    // would hide that content, so rows are always measured and only ever grow.
    const hot = buildGrid({ rowHeights: 30 });

    expect(hot.getPlugin('autoRowSize').isEnabled()).toBe(true);

    hot.destroy();
  });

  it('should keep a measured height that is taller than the one `rowHeights` asks for', () => {
    const hot = buildGrid({ rowHeights: 20 });
    const plugin = hot.getPlugin('autoRowSize');

    // Stand in for a completed measurement, so the assertion does not depend on layout - jsdom
    // reports none.
    plugin.rowHeightsMap.setValueAtIndex(hot.toPhysicalRow(1), 80);

    expect(plugin.getRowHeight(1, 20)).toBe(80);

    hot.destroy();
  });

  it('should keep the height `rowHeights` asks for when it is taller than the measured one', () => {
    const hot = buildGrid({ rowHeights: 200 });
    const plugin = hot.getPlugin('autoRowSize');

    plugin.rowHeightsMap.setValueAtIndex(hot.toPhysicalRow(1), 80);

    expect(plugin.getRowHeight(1, 200)).toBe(200);

    hot.destroy();
  });
});

describe('AutoRowSize#clearCache', () => {
  it('should report that a recalculation is needed once every height has been dropped', () => {
    // `isNeedRecalculate()` slices the height map by `measuredRows`, so zeroing that counter in
    // `clearCache()` would make this answer "nothing to recalculate" at the exact moment every
    // height was wiped - and any caller polling it would silently stop re-measuring.
    const hot = buildGrid();
    const plugin = hot.getPlugin('autoRowSize');

    plugin.rowHeightsMap.setValueAtIndex(hot.toPhysicalRow(0), 40);
    plugin.measuredRows = 3;

    plugin.clearCache();

    expect(plugin.isNeedRecalculate()).toBe(true);

    hot.destroy();
  });

  it('should not spend the scheduled recalculation on a render that has no columns to measure', () => {
    // A column-less grid still reports itself visible - `isVisible()` is a CSS-display check - so
    // nothing but an explicit guard stops the sweep running against an empty column range. It would
    // write a near-empty height for every row, and because those entries are no longer `null` they
    // would never be re-measured: the rows stay stuck at the default height once the columns come
    // back. `calculateVisibleRowsHeight()` bails out on this grid for the same reason.
    //
    // The container has to be IN the document: `isVisible()` answers `false` for a detached
    // element, which would skip the whole branch and make this pass without measuring anything.
    const container = document.createElement('div');

    document.body.appendChild(container);

    const hot = new Handsontable(container, {
      data: [['a'], ['b'], ['c']],
      autoRowSize: true,
      licenseKey: TEST_LICENSE_KEY,
    });
    const plugin = hot.getPlugin('autoRowSize');

    expect(hot.view.isVisible()).toBe(true);

    hot.updateSettings({ columns: [] });

    expect(hot.countCols()).toBe(0);

    plugin.clearCache();
    hot.render();

    // Nothing was measured, so nothing was recorded as measured either.
    expect(plugin.rowHeightsMap.getValues().every((value: number | null) => value === null)).toBe(true);

    hot.destroy();
    container.remove();
  });
});

describe('AutoRowSize selective cache clearing', () => {
  /**
   * Builds a grid attached to the document, so `isVisible()` answers `true` and the render path
   * under test is actually reached.
   *
   * @param {number} rows How many rows the grid holds.
   * @returns {object} The instance and its container.
   */
  function buildAttachedGrid(rows = 30) {
    const container = document.createElement('div');

    document.body.appendChild(container);

    const hot = new Handsontable(container, {
      data: Array.from({ length: rows }, (_, row) => [`r${row}`]),
      autoRowSize: true,
      licenseKey: TEST_LICENSE_KEY,
    });

    return { hot, container };
  }

  // The "off-screen row gets re-measured" half of the selective forms is NOT asserted here: jsdom
  // has no layout, so every row falls inside the rendered band and the ordinary visible-band pass
  // measures a cleared row whether or not it was queued. It is covered in
  // `tests/e2e/auto-row-size-clear-cache.spec.ts`, against a real viewport with a real fold.

  it('should keep cleared rows queued rather than measuring them on a column-less grid', () => {
    // With no columns there is nothing to measure, but the pass still writes a height - and once a
    // row holds a number instead of `null` it is never measured again, so it stays at the default
    // height for good when the columns come back. The queue is held instead, not drained.
    const { hot, container } = buildAttachedGrid();
    const plugin = hot.getPlugin('autoRowSize');

    hot.updateSettings({ columns: [] });

    expect(hot.countCols()).toBe(0);

    plugin.clearCache([5]);
    hot.render();

    expect(plugin.rowHeightsMap.getValueAtIndex(5)).toBe(null);

    // The row was held, not dropped: with a column back, it is measured.
    hot.updateSettings({ columns: [{ data: 0 }] });
    hot.render();

    expect(plugin.rowHeightsMap.getValueAtIndex(5)).not.toBe(null);

    hot.destroy();
    container.remove();
  });

  it('should recover when a measurement throws in the idle part of a sweep', () => {
    // The sweep measures `SYNC_CALCULATION_LIMIT` rows inline and hands the rest to an idle task,
    // which is a separate turn - no caller's try/catch can see a throw from there. Left alone,
    // `inProgress` would stay `true` for the instance's life, which also disables the refresh queue,
    // and the recalculation would never be re-owed.
    const container = document.createElement('div');

    document.body.appendChild(container);

    // 600 rows against a sync limit of 3 leaves plenty for the idle continuation, which measures
    // `CALCULATION_STEP` (50) rows a turn.
    const hot = new Handsontable(container, {
      data: Array.from({ length: 600 }, (_, row) => [`r${row}`]),
      autoRowSize: { syncLimit: 3 },
      licenseKey: TEST_LICENSE_KEY,
    });
    const plugin = hot.getPlugin('autoRowSize');
    const measure = plugin.calculateRowsHeight.bind(plugin);
    let calls = 0;

    plugin.calculateRowsHeight = (...args: unknown[]) => {
      calls += 1;

      // Not the inline pass and not the first idle turn - a later one, well inside the async phase.
      if (calls === 4) {
        throw new Error('renderer blew up mid-sweep');
      }

      return (measure as (...a: unknown[]) => void)(...args);
    };

    // `requestIdleTask` falls back to `requestAnimationFrame`, so running that straight away turns
    // the idle continuation into a direct call. The continuation is still the code path under test -
    // the recovery has to live inside `loop()` either way - and driving it here keeps the test off
    // a fixed timer.
    const originalRequestAnimationFrame = window.requestAnimationFrame;

    window.requestAnimationFrame = ((callback: FrameRequestCallback) => {
      callback(0);

      return 0;
    }) as typeof window.requestAnimationFrame;

    try {
      expect(() => plugin.recalculateAllRowsHeight()).toThrow('renderer blew up mid-sweep');
    } finally {
      window.requestAnimationFrame = originalRequestAnimationFrame;
    }

    // The throw landed in the continuation, not the inline pass.
    expect(calls).toBeGreaterThanOrEqual(4);
    // The sweep is no longer believed to be running, so the refresh queue works again.
    expect(plugin.inProgress).toBe(false);

    // The unfinished measurement is owed to the next render, which starts a fresh sweep - and this
    // grid is far larger than its sync limit, so that sweep goes async and says so.
    plugin.calculateRowsHeight = measure;
    hot.render();

    expect(plugin.inProgress).toBe(true);

    hot.destroy();
    container.remove();
  });

  it('should leave the ghost table clean when a renderer throws mid-sweep', () => {
    // The realistic shape of the throw above: it comes from a renderer, which the ghost table runs
    // itself. `GhostTable#addRow` pushes its row object BEFORE running them and fills in `.table`
    // only once they have returned, so a throw leaves a half-built entry behind - and `getHeights()`
    // reads `.table` on every row it holds. Left there, the retry sweep dies on that leftover
    // instead of measuring, and so does every sweep after it: the grid never recovers.
    const container = document.createElement('div');

    document.body.appendChild(container);

    // Armed only after the grid is built: jsdom reports no layout, so the master draw renders every
    // row, and a renderer that throws from the start takes the constructor down instead.
    let failing = false;

    const hot = new Handsontable(container, {
      data: Array.from({ length: 600 }, (_, row) => [`r${row}`]),
      autoRowSize: { syncLimit: 3 },
      renderer(instance: unknown, td: HTMLElement, row: number, ...rest: unknown[]) {
        if (failing && row === 100) {
          throw new Error('renderer blew up mid-sweep');
        }

        td.textContent = String(rest[2] ?? '');
      },
      licenseKey: TEST_LICENSE_KEY,
    });
    const plugin = hot.getPlugin('autoRowSize');

    // Row 100 lands in the idle continuation: the inline pass stops at `syncLimit`, and each turn
    // after it covers `CALCULATION_STEP` rows.
    failing = true;
    const originalRequestAnimationFrame = window.requestAnimationFrame;

    window.requestAnimationFrame = ((callback: FrameRequestCallback) => {
      callback(0);

      return 0;
    }) as typeof window.requestAnimationFrame;

    try {
      expect(() => plugin.recalculateAllRowsHeight()).toThrow('renderer blew up mid-sweep');

      // Nothing half-built is left behind, so the next pass has a table it can measure.
      expect(plugin.ghostTable.rows).toHaveLength(0);

      // The retry must actually measure, not die on a leftover row.
      failing = false;

      expect(() => plugin.recalculateAllRowsHeight()).not.toThrow();
    } finally {
      window.requestAnimationFrame = originalRequestAnimationFrame;
    }

    hot.destroy();
    container.remove();
  });

  // The other half of `#drainRowRefreshQueue()` - that a queue held back while a sweep is running
  // is drained when the sweep ends - has no unit test, and cannot have one here: jsdom reports no
  // layout, so every row falls inside the rendered band and the ordinary visible-band pass measures
  // a queued row whether or not the queue was drained. The two states are indistinguishable.

  it('should still owe the full recalculation after a render whose measurement threw', () => {
    // The ghost table runs the real renderers, so a renderer that throws aborts the sweep. Spending
    // the flag there would leave every unmeasured row at the default height for good.
    //
    // Asserted by counting the sweeps rather than by looking at the heights: the ordinary
    // visible-band pass measures rows on the second render either way, and in jsdom - which reports
    // no layout, so every row falls inside the rendered band - that would make this pass with the
    // flag spent.
    const { hot, container } = buildAttachedGrid();
    const plugin = hot.getPlugin('autoRowSize');
    let sweeps = 0;
    let shouldThrow = true;

    plugin.calculateAllRowsHeight = () => {
      sweeps += 1;

      if (shouldThrow) {
        throw new Error('renderer blew up mid-sweep');
      }
    };

    plugin.clearCache();

    expect(() => hot.render()).toThrow('renderer blew up mid-sweep');
    expect(sweeps).toBe(1);

    // The next render must attempt the sweep again, which only happens if the throw re-owed it.
    shouldThrow = false;
    hot.render();

    expect(sweeps).toBe(2);

    hot.destroy();
    container.remove();
  });
});

describe('AutoRowSize heights measured in idle tasks', () => {
  const ROWS = 350;
  const MEASURED_HEIGHT = 80;
  let container: HTMLElement;
  let hot: ReturnType<typeof buildGrid>;
  let idleTasks: Map<number, FrameRequestCallback>;

  /**
   * Runs the held idle tasks, the ones they queue included.
   *
   * @param {number} [count] How many to run; all of them when not set.
   */
  function runIdleTasks(count = Infinity) {
    for (let i = 0; i < count && idleTasks.size > 0; i++) {
      const [id, callback] = idleTasks.entries().next().value!;

      idleTasks.delete(id);
      callback(0);
    }
  }

  /**
   * The stored heights of every row.
   *
   * @returns {Array<number|null>}
   */
  function storedHeights(): Array<number | null> {
    return hot.getPlugin('autoRowSize').rowHeightsMap.getValues();
  }

  beforeEach(() => {
    container = document.createElement('div');
    document.body.appendChild(container);
    idleTasks = new Map();

    let lastTaskId = 0;

    // `requestIdleTask` falls back to `requestAnimationFrame` in jsdom. Holding those callbacks lets a test stop
    // between two chunks of a sweep.
    jest.spyOn(window, 'requestAnimationFrame').mockImplementation((callback) => {
      lastTaskId += 1;
      idleTasks.set(lastTaskId, callback);

      return lastTaskId;
    });
    jest.spyOn(window, 'cancelAnimationFrame').mockImplementation((id) => {
      idleTasks.delete(id);
    });

    hot = new Handsontable(container, {
      data: Array.from({ length: ROWS }, (_, row) => [`r${row}`]),
      autoRowSize: { syncLimit: 100 },
      width: 200,
      height: 200,
      licenseKey: TEST_LICENSE_KEY,
    });

    const { ghostTable } = hot.getPlugin('autoRowSize');

    // jsdom has no layout, so the ghost table would report 0 for every row.
    jest.spyOn(ghostTable, 'getHeights').mockImplementation((callback) => {
      ghostTable.rows.forEach(({ row }: { row: number }) => callback(row, MEASURED_HEIGHT));
    });

    // For the same reason every row is drawn, and a drawn row is measured by the draw, not by the sweep.
    jest.spyOn(hot.getPlugin('autoRowSize'), 'getFirstVisibleRow').mockReturnValue(0);
    jest.spyOn(hot.getPlugin('autoRowSize'), 'getLastVisibleRow').mockReturnValue(9);

    hot.getPlugin('autoRowSize').clearCache();
    hot.render();
  });

  afterEach(() => {
    hot.destroy();
    container.remove();
    jest.restoreAllMocks();
  });

  it('should store them together, in one render, when the last chunk is measured', () => {
    const afterRender = jest.fn();

    // The synchronous part is stored at once, so an idle chunk is what leaves the rest empty.
    expect(storedHeights()[0]).toBe(MEASURED_HEIGHT);
    expect(storedHeights()[300]).toBeNull();

    hot.addHook('afterRender', afterRender);
    runIdleTasks(3);

    expect(hot.getPlugin('autoRowSize').inProgress).toBe(true);
    expect(storedHeights()[300]).toBeNull();
    expect(afterRender).not.toHaveBeenCalled();

    runIdleTasks();

    expect(hot.getPlugin('autoRowSize').inProgress).toBe(false);
    expect(storedHeights().every(height => height === MEASURED_HEIGHT)).toBe(true);
    expect(afterRender).toHaveBeenCalledTimes(1);
  });

  it('should count as measured until the row is cleared', () => {
    const plugin = hot.getPlugin('autoRowSize');

    runIdleTasks(3);

    expect(plugin.measuredRows).toBeGreaterThan(300);
    expect(plugin.isNeedRecalculate()).toBe(false);

    plugin.clearCacheByRange(300);

    expect(plugin.isNeedRecalculate()).toBe(true);
  });

  it('should not bring back a height measured before the whole cache was cleared', () => {
    runIdleTasks(3);
    hot.getPlugin('autoRowSize').clearCache();

    expect(hot.getPlugin('autoRowSize').isNeedRecalculate()).toBe(true);
  });

  it('should keep the newer height when a row is measured on its own before they are stored', () => {
    const plugin = hot.getPlugin('autoRowSize');

    runIdleTasks(3);
    jest.spyOn(plugin.ghostTable, 'getHeights')
      .mockImplementationOnce((callback: (row: number, height: number) => void) => callback(300, 150));
    plugin.calculateRowsHeight(300, undefined, true);
    runIdleTasks();

    expect(storedHeights()[300]).toBe(150);
    expect(storedHeights()[301]).toBe(MEASURED_HEIGHT);
  });

  it('should be stored when a new measurement of every row starts before the last chunk', () => {
    runIdleTasks(3);

    expect(storedHeights()[300]).toBeNull();

    hot.getPlugin('autoRowSize').recalculateAllRowsHeight();

    expect(storedHeights()[300]).toBe(MEASURED_HEIGHT);
    expect(storedHeights()[ROWS - 1]).toBeNull();
  });

  it('should be stored once when a listener measures every row again before each render', () => {
    const beforeRender = jest.fn(() => hot.getPlugin('autoRowSize').recalculateAllRowsHeight());

    runIdleTasks(3);
    // Before the plugin's own listener, which is the one that applies the heights.
    hot.addHook('beforeRender', beforeRender, -1);
    hot.getPlugin('autoRowSize').recalculateAllRowsHeight();

    expect(beforeRender).toHaveBeenCalledTimes(1);
    expect(storedHeights()[300]).toBe(MEASURED_HEIGHT);

    runIdleTasks();

    expect(hot.getPlugin('autoRowSize').inProgress).toBe(false);
    expect(storedHeights().indexOf(null)).toBe(-1);
  });

  it('should be measured by the next render when a listener threw while a new measurement started', () => {
    let throws = true;

    runIdleTasks(3);
    hot.addHook('afterRender', () => {
      if (throws) {
        throws = false;

        throw new Error('listener blew up');
      }
    });

    expect(() => hot.getPlugin('autoRowSize').recalculateAllRowsHeight()).toThrow('listener blew up');

    hot.render();
    runIdleTasks();

    expect(hot.getPlugin('autoRowSize').inProgress).toBe(false);
    expect(storedHeights().indexOf(null)).toBe(-1);
  });

  it('should not start again when a listener turned the plugin off while a new measurement started', () => {
    const plugin = hot.getPlugin('autoRowSize');

    runIdleTasks(3);
    hot.addHookOnce('afterRender', () => plugin.disablePlugin());
    plugin.recalculateAllRowsHeight();

    expect(plugin.inProgress).toBe(false);
  });

  it('should not render in the middle of a data load while the rows are measured', () => {
    const afterRender = jest.fn();
    const rendersInLoad: number[] = [];

    runIdleTasks(3);
    // Queued until the measuring ends.
    hot.setDataAtCell(300, 0, 'edited');
    hot.addHook('afterRender', afterRender);
    // After the plugin's own listener.
    hot.addHook('afterLoadData', () => rendersInLoad.push(afterRender.mock.calls.length), 1);
    hot.loadData(Array.from({ length: ROWS }, (_, row) => [`r${row}`]));

    expect(rendersInLoad).toEqual([0]);
  });

  it('should not be stored by a new measurement while the renders are held', () => {
    runIdleTasks(3);
    hot.suspendRender();
    hot.getPlugin('autoRowSize').recalculateAllRowsHeight();

    expect(storedHeights()[300]).toBeNull();

    runIdleTasks();
    hot.resumeRender();

    expect(storedHeights().indexOf(null)).toBe(-1);
  });

  it('should be stored for the rows within `syncLimit` once a sweep of idle tasks alone is past them', () => {
    const { ghostTable } = hot.getPlugin('autoRowSize');
    // Only whether AutoColumnSize is measuring matters to the plugin, so a stand-in answers it.
    const columnSweep = { enabled: true, isReMeasurePending: () => true };
    const getPlugin = hot.getPlugin.bind(hot) as (name: string) => unknown;

    jest.spyOn(hot, 'getPlugin').mockImplementation(((name: string) => (
      name === 'autoColumnSize' ? columnSweep : getPlugin(name)
    )) as typeof hot.getPlugin);

    const newHeight = MEASURED_HEIGHT + 40;

    runIdleTasks();
    // The rows are measured at the widths the column sweep is about to change, so another sweep is owed to its end.
    hot.loadData(Array.from({ length: ROWS }, (_, row) => [`r${row}`]));
    runIdleTasks();

    expect(storedHeights()[50]).toBe(MEASURED_HEIGHT);

    jest.spyOn(ghostTable, 'getHeights').mockImplementation((callback) => {
      ghostTable.rows.forEach(({ row }: { row: number }) => callback(row, newHeight));
    });
    columnSweep.isReMeasurePending = () => false;
    hot.render();

    const afterRender = jest.fn();

    hot.addHook('afterRender', afterRender);

    // One chunk leaves rows 51 to 100 to the next one.
    runIdleTasks(1);

    expect(storedHeights()[50]).toBe(MEASURED_HEIGHT);

    runIdleTasks(1);

    expect(hot.getPlugin('autoRowSize').inProgress).toBe(true);
    expect(storedHeights()[50]).toBe(newHeight);
    expect(storedHeights()[300]).toBe(MEASURED_HEIGHT);
    expect(afterRender).toHaveBeenCalledTimes(1);

    runIdleTasks();

    expect(storedHeights().every(height => height === newHeight)).toBe(true);
    expect(afterRender).toHaveBeenCalledTimes(2);
  });

  it('should be measured for every row when the rows are reordered before the last chunk', () => {
    runIdleTasks(2);
    hot.rowIndexMapper.setIndexesSequence(hot.rowIndexMapper.getIndexesSequence().reverse());
    runIdleTasks();

    expect(hot.getPlugin('autoRowSize').inProgress).toBe(false);
    expect(storedHeights().indexOf(null)).toBe(-1);
  });

  it('should be measured for the last row when a row is inserted before the last chunk', () => {
    runIdleTasks(2);
    hot.alter('insert_row_above', 0, 1);
    runIdleTasks();

    expect(storedHeights()).toHaveLength(ROWS + 1);
    expect(storedHeights().indexOf(null)).toBe(-1);
  });

  it('should be measured after a renderer threw while a draw measured its rows', () => {
    const plugin = hot.getPlugin('autoRowSize');

    jest.spyOn(plugin, 'getFirstVisibleRow').mockReturnValue(300);
    jest.spyOn(plugin, 'getLastVisibleRow').mockReturnValue(309);

    const addRow = jest.spyOn(plugin.ghostTable, 'addRow').mockImplementationOnce((row: number) => {
      plugin.ghostTable.rows.push({ row } as never);

      throw new Error('renderer');
    });

    expect(() => hot.runHooks('beforeViewRender', false, {})).toThrow('renderer');
    expect(plugin.ghostTable.rows).toHaveLength(0);

    addRow.mockRestore();
    runIdleTasks();

    expect(storedHeights().indexOf(null)).toBe(-1);
  });

  it('should not be measured by every draw after a listener threw before they were stored', () => {
    const plugin = hot.getPlugin('autoRowSize');

    runIdleTasks(3);
    // Before the plugin's own listener, which is the one that applies the heights.
    hot.addHookOnce('beforeRender', () => {
      throw new Error('listener blew up');
    }, -1);

    expect(() => plugin.recalculateAllRowsHeight()).toThrow('listener blew up');

    (plugin.ghostTable.getHeights as jest.Mock).mockClear();
    hot.runHooks('beforeViewRender', false, {});

    expect(plugin.ghostTable.getHeights).not.toHaveBeenCalled();
  });

  it('should be measured once when a listener starts a new measurement in the render that stores them', () => {
    const plugin = hot.getPlugin('autoRowSize');
    const calculateAllRowsHeight = jest.spyOn(plugin, 'calculateAllRowsHeight');

    runIdleTasks(3);
    hot.addHookOnce('afterRender', () => plugin.recalculateAllRowsHeight());
    plugin.recalculateAllRowsHeight();

    expect(calculateAllRowsHeight).toHaveBeenCalledTimes(1);

    runIdleTasks();

    expect(storedHeights().indexOf(null)).toBe(-1);
  });

  it('should be measured again when a listener measures a part of the grid in the render that stores them', () => {
    const plugin = hot.getPlugin('autoRowSize');
    const calculateAllRowsHeight = jest.spyOn(plugin, 'calculateAllRowsHeight');

    runIdleTasks(3);
    hot.addHookOnce('afterRender', () => plugin.calculateAllRowsHeight(0));
    plugin.recalculateAllRowsHeight();

    expect(calculateAllRowsHeight).toHaveBeenCalledTimes(2);
    expect(calculateAllRowsHeight).toHaveBeenLastCalledWith({ from: 0, to: 0 }, true);
  });

  describe('when a measurement within `syncLimit` follows an interrupted one', () => {
    const newHeight = MEASURED_HEIGHT + 40;

    beforeEach(() => {
      const plugin = hot.getPlugin('autoRowSize');

      runIdleTasks();
      (plugin.ghostTable.getHeights as jest.Mock).mockImplementation((callback) => {
        plugin.ghostTable.rows.forEach(({ row }: { row: number }) => callback(row, newHeight));
      });
      plugin.recalculateAllRowsHeight();
      runIdleTasks(3);
      hot.updateSettings({ autoRowSize: { syncLimit: '100%' } });
    });

    it('should be stored in a render that holds the first row in view', () => {
      const afterRender = jest.fn();
      const keepFirstVisibleRowInPlace = jest.spyOn(hot.view, 'keepFirstVisibleRowInPlace');

      expect(storedHeights()[300]).toBe(MEASURED_HEIGHT);

      hot.addHook('afterRender', afterRender);
      hot.getPlugin('autoRowSize').calculateAllRowsHeight();

      expect(storedHeights()[300]).toBe(newHeight);
      expect(keepFirstVisibleRowInPlace).toHaveBeenCalledTimes(1);
      expect(afterRender).toHaveBeenCalledTimes(1);
    });

    it('should be stored once when a listener measures the rows before each render', () => {
      const beforeRender = jest.fn(() => hot.getPlugin('autoRowSize').calculateAllRowsHeight());

      hot.addHook('beforeRender', beforeRender, -1);
      hot.getPlugin('autoRowSize').calculateAllRowsHeight();

      expect(beforeRender).toHaveBeenCalledTimes(1);
      expect(storedHeights()[300]).toBe(newHeight);
    });
  });

  it('should be stored when a column is resized before the last chunk', () => {
    const registerTimeout = jest.spyOn(hot, '_registerTimeout').mockImplementation(() => 0);

    runIdleTasks(3);
    hot.runHooks('beforeColumnResize', 60, 0, false);

    expect(storedHeights()[300]).toBeNull();

    (registerTimeout.mock.calls[0][0] as () => void)();

    expect(storedHeights()[300]).toBe(MEASURED_HEIGHT);
    expect(hot.getPlugin('autoRowSize').inProgress).toBe(true);
  });

  it('should be stored when the plugin is turned off while the renders are held', () => {
    hot.suspendRender();
    runIdleTasks();

    expect(storedHeights()[300]).toBeNull();

    hot.getPlugin('autoRowSize').disablePlugin();

    expect(storedHeights()[300]).toBe(MEASURED_HEIGHT);

    hot.resumeRender();
  });
});

describe('AutoRowSize heights of new data with stretched columns', () => {
  const MEASURED_HEIGHT = 80;
  let container: HTMLElement;
  let hot: ReturnType<typeof buildGrid>;

  /**
   * The stored heights of every row.
   *
   * @returns {Array<number|null>}
   */
  function storedHeights(): Array<number | null> {
    return hot.getPlugin('autoRowSize').rowHeightsMap.getValues();
  }

  beforeEach(() => {
    registerPlugin(StretchColumns);

    container = document.createElement('div');
    document.body.appendChild(container);

    hot = new Handsontable(container, {
      data: Array.from({ length: 50 }, (_, row) => [`r${row}`]),
      autoRowSize: true,
      stretchH: 'all',
      width: 200,
      height: 200,
      licenseKey: TEST_LICENSE_KEY,
    });

    const plugin = hot.getPlugin('autoRowSize');

    // jsdom has no layout, so the ghost table would report 0 for every row.
    jest.spyOn(plugin.ghostTable, 'getHeights').mockImplementation((callback) => {
      plugin.ghostTable.rows.forEach(({ row }: { row: number }) => callback(row, MEASURED_HEIGHT));
    });
    // For the same reason every row is drawn, and a drawn row is measured by the draw, not by the sweep.
    jest.spyOn(plugin, 'getFirstVisibleRow').mockReturnValue(0);
    jest.spyOn(plugin, 'getLastVisibleRow').mockReturnValue(9);
  });

  afterEach(() => {
    hot.destroy();
    container.remove();
    jest.restoreAllMocks();
  });

  it('should be measured once the grid is visible when the data is loaded into a hidden one', () => {
    const isVisible = jest.spyOn(hot.view, 'isVisible').mockReturnValue(false);
    const idleTasks: FrameRequestCallback[] = [];

    // `requestIdleTask` falls back to `requestAnimationFrame` in jsdom.
    jest.spyOn(window, 'requestAnimationFrame').mockImplementation(callback => idleTasks.push(callback));

    hot.loadData(Array.from({ length: 40 }, (_, row) => [`new ${row}`]));

    expect(storedHeights()[30]).toBeNull();

    isVisible.mockReturnValue(true);
    hot.render();
    idleTasks.forEach(task => task(0));

    expect(storedHeights()).toEqual(Array(40).fill(MEASURED_HEIGHT));
  });

  it('should be measured by the next render when a renderer threw while they were measured', () => {
    const { ghostTable } = hot.getPlugin('autoRowSize');
    const addRow = jest.spyOn(ghostTable, 'addRow').mockImplementation(() => {
      throw new Error('renderer');
    });

    expect(() => hot.loadData(Array.from({ length: 40 }, (_, row) => [`new ${row}`]))).toThrow('renderer');

    addRow.mockRestore();
    hot.render();

    expect(storedHeights()).toEqual(Array(40).fill(MEASURED_HEIGHT));
  });
});

describe('AutoRowSize and a row inserted into a grid that can trim rows', () => {
  afterEach(() => {
    jest.restoreAllMocks();
  });

  it('should not measure the other rows again', () => {
    registerPlugin(TrimRows);

    const container = document.createElement('div');

    document.body.appendChild(container);

    const hot = buildGridIn(container, {
      data: Array.from({ length: 50 }, (_, row) => [`r${row}`]),
      trimRows: true,
    });
    const plugin = hot.getPlugin('autoRowSize');
    const idleTasks: FrameRequestCallback[] = [];

    jest.spyOn(plugin.ghostTable, 'getHeights').mockImplementation((callback) => {
      plugin.ghostTable.rows.forEach(({ row }: { row: number }) => callback(row, 80));
    });
    jest.spyOn(plugin, 'getFirstVisibleRow').mockReturnValue(0);
    jest.spyOn(plugin, 'getLastVisibleRow').mockReturnValue(9);
    jest.spyOn(window, 'requestAnimationFrame').mockImplementation(callback => idleTasks.push(callback));
    plugin.recalculateAllRowsHeight();

    const addRow = jest.spyOn(plugin.ghostTable, 'addRow');

    hot.alter('insert_row_below', 49, 1);
    idleTasks.forEach(task => task(0));

    const measuredBelowTheFold = addRow.mock.calls.map(([row]) => row).filter(row => row > 9);

    expect(new Set(measuredBelowTheFold)).toEqual(new Set([50]));
    expect(plugin.rowHeightsMap.getValueAtIndex(50)).toBe(80);

    hot.destroy();
    container.remove();
  });
});

describe('AutoRowSize default settings', () => {
  it('should not declare a `useHeaders` setting, because it never reads one', () => {
    // AutoColumnSize does read `useHeaders` - it decides whether a column header is rendered beside
    // the samples it measures. AutoRowSize has no such choice to offer, so declaring the key would
    // hand the user a switch that changes nothing.
    // Asserted as an absence, not as the whole key set: `syncLimit` is documented as an
    // `autoRowSize` option, so pinning the exact shape here would stand in the way of ever
    // declaring it.
    expect(AutoRowSize.DEFAULT_SETTINGS).not.toHaveProperty('useHeaders');
  });

  it('should still declare the settings it does read', () => {
    expect(AutoRowSize.DEFAULT_SETTINGS.samplingRatio).toBe(null);
    expect(AutoRowSize.DEFAULT_SETTINGS.allowSampleDuplicates).toBe(false);
  });
});

describe('AutoRowSize and a change written to a trimmed record', () => {
  it('should drop the cached height of a record a trim took out of the visual rows while its change waited', async() => {
    registerPlugin(TrimRows);

    const answers: Array<(valid: boolean) => void> = [];
    const hot = buildGrid({
      trimRows: true,
      validator: (value: unknown, callback: (valid: boolean) => void) => {
        answers.push(callback);
      },
    });
    const plugin = hot.getPlugin('autoRowSize');

    plugin.rowHeightsMap.setValueAtIndex(1, 80);
    hot.setDataAtCell(1, 0, 'tall');

    for (let i = 0; i < 10; i++) {
      await Promise.resolve();
    }

    hot.getPlugin('trimRows').trimRow(1);
    answers.splice(0).forEach(answer => answer(true));

    for (let i = 0; i < 10; i++) {
      await Promise.resolve();
    }

    expect(hot.getSourceDataAtCell(1, 0)).toBe('tall');
    expect(plugin.rowHeightsMap.getValueAtIndex(1)).toBeNull();

    hot.destroy();
  });
});
