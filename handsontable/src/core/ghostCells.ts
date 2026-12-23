import type { HotInstance } from './types';

/**
 * How many passes in a row run without a delay, when each follows the one before it at once.
 */
const IMMEDIATE_PASSES_LIMIT = 10;

/**
 * A pass requested sooner than this after the previous one counts as its consequence, in milliseconds.
 */
const CONSEQUENCE_TIME = 100;

/**
 * The delay of a pass over the limit, in milliseconds.
 */
const PASS_DELAY = 1000;

/**
 * Fills the ghost cells whose content a framework renders on its own schedule, such as a React component.
 */
export interface GhostCellsFiller {
  /**
   * Tells whether a renderer left a ghost cell without its content since the last commit or discard.
   */
  hasRequests(): boolean;
  /**
   * Renders the requested content into the ghost cells before it returns. Returns `false` when the framework
   * rendered nothing, and the cells hold their provisional content.
   */
  commit(): boolean;
  /**
   * Forgets the requests. The cells keep the provisional content the renderer gave them.
   */
  discard(): void;
  /**
   * Forgets the content it kept from earlier commits.
   */
  invalidate(): void;
}

/**
 * Coordinates the auto-size plugins with a renderer that cannot fill a ghost cell when core calls it. React
 * commits nothing while it runs an effect, and a wrapper calls `init()` and `updateSettings()` from one. A
 * measurement made there takes a provisional size, and one microtask later, outside of the framework's work,
 * the same columns and rows are measured again with their content in place.
 *
 * One grid holds one object. Without a filler it does nothing.
 */
export class GhostCells {
  /**
   * The grid.
   */
  readonly #hot: HotInstance;
  /**
   * The object that fills the ghost cells, or `null` when every renderer fills them itself.
   */
  #filler: GhostCellsFiller | null = null;
  /**
   * `true` while the running code is known to be outside of the framework's own work.
   */
  #canCommit = false;
  /**
   * `true` while the filler commits. An effect of the content can update the grid, and a commit cannot nest.
   */
  #isCommitting = false;
  /**
   * The physical columns measured from provisional content.
   */
  readonly #deferredColumns = new Set<number>();
  /**
   * The physical rows measured from provisional content.
   */
  readonly #deferredRows = new Set<number>();
  /**
   * `true` when the next pass measures every column and row.
   */
  #isEverythingDeferred = false;
  /**
   * `true` while a pass waits for its microtask.
   */
  #isPassScheduled = false;
  /**
   * How many passes ran in a row, each requested right after the one before it.
   */
  #consecutivePasses = 0;
  /**
   * When the last pass ended.
   */
  #lastPassTime = 0;

  /**
   * Creates the coordinator of one grid.
   *
   * @param {Core} hot The grid.
   */
  constructor(hot: HotInstance) {
    this.#hot = hot;
  }

  /**
   * Sets the object that fills the ghost cells.
   *
   * @param {object} filler The filler.
   */
  setFiller(filler: GhostCellsFiller): void {
    this.#filler = filler;
  }

  /**
   * Runs a callback in which the filler may commit. Call it only from a task of its own (an idle task, a
   * microtask) or from a DOM event, never from code a framework wrapper can run inside an effect.
   *
   * @param {Function} callback The callback.
   * @returns {*} What the callback returned.
   */
  runCommittable<T>(callback: () => T): T {
    const couldCommit = this.#canCommit;

    this.#canCommit = true;

    try {
      return callback();
    } finally {
      this.#canCommit = couldCommit;
    }
  }

  /**
   * Tells whether a ghost cell waits for its content.
   *
   * @returns {boolean}
   */
  hasRequests(): boolean {
    return this.#filler?.hasRequests() ?? false;
  }

  /**
   * Tells whether some columns have a width measured from provisional content.
   *
   * @returns {boolean}
   */
  hasDeferredColumns(): boolean {
    return this.#deferredColumns.size > 0;
  }

  /**
   * Tells whether the last width of a column came from provisional content.
   *
   * @param {number} physicalColumn The physical column.
   * @returns {boolean}
   */
  isColumnDeferred(physicalColumn: number): boolean {
    return this.#deferredColumns.has(physicalColumn);
  }

  /**
   * Tells whether the last height of a row came from provisional content.
   *
   * @param {number} physicalRow The physical row.
   * @returns {boolean}
   */
  isRowDeferred(physicalRow: number): boolean {
    return this.#deferredRows.has(physicalRow);
  }

  /**
   * Fills the waiting ghost cells, or defers the columns and rows they belong to.
   *
   * @param {number[]} visualColumns The visual columns the ghost table holds.
   * @param {number[]} visualRows The visual rows the ghost table holds.
   */
  fill(visualColumns: number[], visualRows: number[]): void {
    if (this.#canCommit && !this.#isCommitting) {
      this.#isCommitting = true;

      try {
        if (this.#filler!.commit()) {
          return;
        }
      } finally {
        this.#isCommitting = false;
      }
    }

    this.#filler!.discard();
    this.#collect(this.#deferredColumns, visualColumns, column => this.#hot.toPhysicalColumn(column));
    this.#collect(this.#deferredRows, visualRows, row => this.#hot.toPhysicalRow(row));
    this.#schedulePass();
  }

  /**
   * Drops the content kept from earlier commits, so that the next measurement renders every measured cell again.
   */
  invalidate(): void {
    this.#filler?.invalidate();
  }

  /**
   * Schedules the pass that did not run because the grid was hidden. A grid shown again at the size it had
   * before does not render.
   */
  resume(): void {
    if (this.#deferredColumns.size > 0 || this.#deferredRows.size > 0 || this.#isEverythingDeferred) {
      this.#schedulePass();
    }
  }

  /**
   * Schedules a new measurement of every column and row, for content that changed without a data change.
   */
  remeasureAll(): void {
    this.#isEverythingDeferred = true;
    this.#schedulePass();
  }

  /**
   * Adds the physical index of each visual index to a set. A header (a negative index) has none.
   *
   * @param {Set<number>} target The set.
   * @param {number[]} visualIndexes The visual indexes.
   * @param {Function} toPhysical Translates a visual index.
   */
  #collect(target: Set<number>, visualIndexes: number[], toPhysical: (index: number) => number | null): void {
    visualIndexes.forEach((visualIndex) => {
      const physicalIndex = visualIndex < 0 ? null : toPhysical(visualIndex);

      if (physicalIndex !== null) {
        target.add(physicalIndex);
      }
    });
  }

  /**
   * Schedules one pass for everything deferred in the current task.
   *
   * A component that updates its parent when it mounts can ask for a pass after each pass, forever. Such passes
   * get a delay after the first few, so they do not hold the page, and the last change is still measured.
   */
  #schedulePass(): void {
    if (this.#isPassScheduled) {
      return;
    }

    this.#isPassScheduled = true;

    if (Date.now() - this.#lastPassTime > CONSEQUENCE_TIME) {
      this.#consecutivePasses = 0;
    }

    const runPass = () => {
      this.#isPassScheduled = false;
      this.#consecutivePasses += 1;

      try {
        this.#measureDeferred();
      } finally {
        this.#lastPassTime = Date.now();
      }
    };

    if (this.#consecutivePasses < IMMEDIATE_PASSES_LIMIT) {
      this.#hot.rootWindow.queueMicrotask(runPass);
    } else {
      this.#hot._registerTimeout(runPass, PASS_DELAY);
    }
  }

  /**
   * Measures the deferred columns, then the deferred rows, whose heights depend on the column widths, and
   * renders when a size changed. The render may commit too, so it never defers what it measures itself.
   *
   * The work stays owed while the grid is hidden, until `resume()` or a render of the visible grid.
   */
  #measureDeferred(): void {
    if (this.#hot.isDestroyed || !this.#filler || !this.#hot.view?.isVisible()) {
      return;
    }

    const columns = this.#toSortedVisual(this.#deferredColumns, column => this.#hot.toVisualColumn(column));
    const rows = this.#toSortedVisual(this.#deferredRows, row => this.#hot.toVisualRow(row));
    const isEverythingDeferred = this.#isEverythingDeferred;

    this.#deferredColumns.clear();
    this.#deferredRows.clear();
    this.#isEverythingDeferred = false;

    this.runCommittable(() => {
      const autoColumnSize = this.#hot.getPlugin('autoColumnSize');
      const autoRowSize = this.#hot.getPlugin('autoRowSize');

      if (isEverythingDeferred) {
        // A renderer's effect can destroy the grid while its component is measured.
        [
          () => autoColumnSize?.remeasureContent(),
          () => autoRowSize?.remeasureContent(),
          () => this.#hot.render(),
        ].forEach(step => !this.#hot.isDestroyed && step());

        return;
      }

      const haveWidthsChanged = autoColumnSize?.measureDeferredColumns(columns) ?? false;
      const haveHeightsChanged = !this.#hot.isDestroyed &&
        (autoRowSize?.measureDeferredRows(rows, haveWidthsChanged) ?? false);

      if (!this.#hot.isDestroyed && (haveWidthsChanged || haveHeightsChanged)) {
        this.#hot.render();
      }
    });
  }

  /**
   * Translates physical indexes to sorted visual ones. An index trimmed or removed meanwhile is left out.
   *
   * @param {Set<number>} physicalIndexes The physical indexes.
   * @param {Function} toVisual Translates a physical index.
   * @returns {number[]}
   */
  #toSortedVisual(physicalIndexes: Set<number>, toVisual: (index: number) => number | null): number[] {
    return Array.from(physicalIndexes, toVisual)
      .filter((index): index is number => index !== null)
      .sort((a, b) => a - b);
  }
}
