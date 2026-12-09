import type { CellProp } from '../../dataMap/valueOverlay';

/**
 * A column as the `dependsOn` index reads it: the property it is bound to, and its `dependsOn` option as declared.
 */
export interface DependsOnColumn {
  prop: CellProp;
  dependsOn: unknown;
}

/**
 * Why a `dependsOn` value, or one entry of it, was ignored.
 */
export interface DependsOnProblem {
  column: number;
  reason: 'not-an-array' | 'invalid-entry' | 'unknown-column' | 'self';
  entry?: unknown;
}

/**
 * Resolves one `dependsOn` entry to a physical column.
 *
 * @param {*} entry The entry: a property, or a physical column index.
 * @param {number} count The number of columns.
 * @param {Map} columnOfProp Property → physical column.
 * @returns {number|string} The physical column, or the reason the entry is ignored.
 */
function resolveDependsOnEntry(
  entry: unknown,
  count: number,
  columnOfProp: Map<CellProp, number>,
): number | 'invalid-entry' | 'unknown-column' {
  if (typeof entry === 'number') {
    return Number.isInteger(entry) && entry >= 0 && entry < count ? entry : 'unknown-column';
  }

  if (typeof entry !== 'string') {
    return 'invalid-entry';
  }

  return columnOfProp.get(entry) ?? 'unknown-column';
}

/**
 * Resolves the `dependsOn` value of one column to the physical columns it names, and reports what it ignores.
 *
 * @param {number} column The physical column.
 * @param {*} dependsOn Its `dependsOn` option.
 * @param {number} count The number of columns.
 * @param {Map} columnOfProp Property → physical column.
 * @param {object[]} problems Collects what is ignored.
 * @returns {number[]}
 */
function resolveDependsOn(
  column: number,
  dependsOn: unknown,
  count: number,
  columnOfProp: Map<CellProp, number>,
  problems: DependsOnProblem[],
): number[] {
  if (dependsOn === undefined || dependsOn === null) {
    return [];
  }

  if (!Array.isArray(dependsOn)) {
    problems.push({ column, reason: 'not-an-array' });

    return [];
  }

  const resolved: number[] = [];

  dependsOn.forEach((entry) => {
    const target = resolveDependsOnEntry(entry, count, columnOfProp);

    if (typeof target === 'string') {
      problems.push({ column, reason: target, entry });

    } else if (target === column) {
      problems.push({ column, reason: 'self', entry });

    } else if (!resolved.includes(target)) {
      resolved.push(target);
    }
  });

  return resolved;
}

/**
 * Collects every column a column follows, through other columns too. A cycle ends the walk.
 *
 * @param {number} column The physical column.
 * @param {Array<number[]>} direct The columns each column names itself.
 * @returns {number[]} In the order the walk reaches them.
 */
function closeOver(column: number, direct: number[][]): number[] {
  const reached: number[] = [];
  const queue = [...direct[column]];

  while (queue.length > 0) {
    const target = queue.shift()!;

    if (target !== column && !reached.includes(target)) {
      reached.push(target);
      queue.push(...direct[target]);
    }
  }

  return reached;
}

/**
 * Which columns follow which, from the `dependsOn` column option. Columns are physical indexes; precedents
 * are column properties, the keys the pending store uses.
 */
export class DependsOnIndex {
  /**
   * Physical column → the properties it follows, directly or through other columns.
   */
  #precedents = new Map<number, CellProp[]>();
  /**
   * Property → the physical columns that follow it, directly or through other columns.
   */
  #dependents = new Map<CellProp, number[]>();

  /**
   * Builds the index from the columns of a grid, in physical order.
   *
   * @param {object[]} columns The property and the `dependsOn` option of each physical column.
   * @returns {object} The index, and what it ignored.
   */
  static build(columns: DependsOnColumn[]): { index: DependsOnIndex; problems: DependsOnProblem[] } {
    const problems: DependsOnProblem[] = [];
    const columnOfProp = new Map<CellProp, number>();

    columns.forEach(({ prop }, column) => {
      if (!columnOfProp.has(prop)) {
        columnOfProp.set(prop, column);
      }
    });

    const direct = columns.map(({ dependsOn }, column) => (
      resolveDependsOn(column, dependsOn, columns.length, columnOfProp, problems)
    ));
    const index = new DependsOnIndex();

    direct.forEach((targets, column) => {
      if (targets.length === 0) {
        return;
      }

      const closure = closeOver(column, direct);

      index.#precedents.set(column, closure.map(target => columns[target].prop));
      closure.forEach((target) => {
        const { prop } = columns[target];
        const dependents = index.#dependents.get(prop) ?? [];

        dependents.push(column);
        index.#dependents.set(prop, dependents);
      });
    });

    return { index, problems };
  }

  /**
   * Whether no column declares a usable `dependsOn`.
   *
   * @returns {boolean}
   */
  get isEmpty(): boolean {
    return this.#precedents.size === 0;
  }

  /**
   * Returns the properties a column follows.
   *
   * @param {number} physicalColumn The physical column.
   * @returns {Array}
   */
  getPrecedents(physicalColumn: number): CellProp[] {
    return this.#precedents.get(physicalColumn) ?? [];
  }

  /**
   * Returns the physical columns that follow a property.
   *
   * @param {string|number|Function} prop A column property.
   * @returns {number[]}
   */
  getDependents(prop: CellProp): number[] {
    return this.#dependents.get(prop) ?? [];
  }
}

/**
 * How many committed values of formula cells one grid keeps, shared by the sheet shown and the sheets the
 * sheets bar hides, and how many it keeps now.
 */
export interface ImpactBudget {
  limit: number;
  used: number;
}

/**
 * The committed value of a formula cell, kept before the first pending change reached it.
 */
export interface ImpactBaseline {
  /**
   * The value the cell showed before the changes.
   */
  committed: unknown;
  /**
   * The sheet whose session reached the cell first (the sheets bar's sheet id, or `-1` without it). Its commit
   * or discard drops the value.
   */
  owner: number;
  /**
   * `true` for a value read from the formula engine for a sheet that is not shown: it is turned into the
   * value the grid shows (a date cell's date) once that sheet is shown.
   */
  raw: boolean;
}

/**
 * One kept value, with the cell it belongs to.
 */
export interface ImpactBaselineEntry extends ImpactBaseline {
  row: number;
  column: number;
}

/**
 * The committed values of the formula cells pending changes can reach, by row and column: physical indexes
 * for the sheet shown, the formula engine's indexes for a sheet that is not shown. No DOM and no `hot`.
 */
export class ImpactBaselines {
  /**
   * The limit, shared with the other instances of the grid.
   */
  #budget: ImpactBudget;
  /**
   * Row → column → the kept value.
   */
  #rows = new Map<number, Map<number, ImpactBaseline>>();
  /**
   * The number of cells held.
   */
  #size = 0;

  /**
   * @param {object} budget The limit, shared with the other instances of the grid.
   */
  constructor(budget: ImpactBudget) {
    this.#budget = budget;
  }

  /**
   * The number of cells held.
   *
   * @returns {number}
   */
  get size(): number {
    return this.#size;
  }

  /**
   * Whether the shared limit is reached, so no new cell is taken.
   *
   * @returns {boolean}
   */
  get isFull(): boolean {
    return this.#budget.used >= this.#budget.limit;
  }

  /**
   * Keeps the committed value of a cell. The first value wins: a later call is made with a value the pending
   * changes already moved.
   *
   * @param {number} row The row.
   * @param {number} column The column.
   * @param {*} committed The value the cell shows now.
   * @param {number} owner The sheet whose session reaches the cell.
   * @param {boolean} [raw] Whether the value is the formula engine's, for a sheet that is not shown.
   * @returns {boolean} `false` when the limit kept the cell out.
   */
  capture(row: number, column: number, committed: unknown, owner: number, raw = false): boolean {
    let cells = this.#rows.get(row);

    if (cells?.has(column)) {
      return true;
    }

    if (this.isFull) {
      return false;
    }

    if (cells === undefined) {
      cells = new Map();
      this.#rows.set(row, cells);
    }

    cells.set(column, { committed, owner, raw });
    this.#count(1);

    return true;
  }

  /**
   * @param {number} row The row.
   * @param {number} column The column.
   * @returns {boolean}
   */
  has(row: number, column: number): boolean {
    return this.#rows.get(row)?.has(column) === true;
  }

  /**
   * @param {number} row The row.
   * @param {number} column The column.
   * @returns {object|undefined} The kept value, or `undefined` for a cell not held.
   */
  get(row: number, column: number): Readonly<ImpactBaseline> | undefined {
    return this.#rows.get(row)?.get(column);
  }

  /**
   * Drops one cell.
   *
   * @param {number} row The row.
   * @param {number} column The column.
   * @returns {boolean} `true` when the cell was held.
   */
  delete(row: number, column: number): boolean {
    const cells = this.#rows.get(row);

    if (cells?.delete(column) !== true) {
      return false;
    }

    this.#count(-1);

    if (cells.size === 0) {
      this.#rows.delete(row);
    }

    return true;
  }

  /**
   * @returns {object[]} Every cell held.
   */
  entries(): ImpactBaselineEntry[] {
    const entries: ImpactBaselineEntry[] = [];

    this.#rows.forEach((cells, row) => {
      cells.forEach((baseline, column) => {
        entries.push({ row, column, ...baseline });
      });
    });

    return entries;
  }

  /**
   * Moves the cells to their rows after an insert or a removal.
   *
   * @param {Function} toRow Returns the new row, or `null` for a removed one.
   */
  remapRows(toRow: (row: number) => number | null) {
    if (this.#size === 0) {
      return;
    }

    const rows = new Map<number, Map<number, ImpactBaseline>>();

    this.#rows.forEach((cells, row) => {
      const target = toRow(row);

      if (target === null) {
        this.#count(-cells.size);

      } else {
        rows.set(target, cells);
      }
    });
    this.#rows = rows;
  }

  /**
   * Moves the cells to their columns after an insert or a removal.
   *
   * @param {Function} toColumn Returns the new column, or `null` for a removed one.
   */
  remapColumns(toColumn: (column: number) => number | null) {
    if (this.#size === 0) {
      return;
    }

    this.#rows.forEach((cells, row) => {
      const moved = new Map<number, ImpactBaseline>();

      cells.forEach((baseline, column) => {
        const target = toColumn(column);

        if (target === null) {
          this.#count(-1);

        } else {
          moved.set(target, baseline);
        }
      });
      this.#rows.set(row, moved);
    });
  }

  /**
   * Drops the cells a sheet's session reached first: that session was committed or discarded.
   *
   * @param {number} owner The sheet.
   */
  dropOwner(owner: number) {
    this.#rows.forEach((cells, row) => {
      cells.forEach((baseline, column) => {
        if (baseline.owner === owner) {
          cells.delete(column);
          this.#count(-1);
        }
      });

      if (cells.size === 0) {
        this.#rows.delete(row);
      }
    });
  }

  /**
   * Drops everything.
   */
  clear() {
    this.#count(-this.#size);
    this.#rows.clear();
  }

  /**
   * Counts cells in or out, here and in the shared budget.
   *
   * @param {number} amount The change.
   */
  #count(amount: number) {
    this.#size += amount;
    this.#budget.used += amount;
  }
}

/**
 * The source cells whose formula dependents were already collected in a session, by physical row and column
 * property: a later change of the same cell reaches no dependent the first one did not.
 */
export class WalkedSources {
  /**
   * Physical row → the properties walked in it.
   */
  #rows = new Map<number, Set<CellProp>>();

  /**
   * Records that the dependents of a source cell are collected.
   *
   * @param {number} physicalRow The physical row.
   * @param {string|number|Function} prop The column property.
   * @returns {boolean} `false` when they were collected before.
   */
  markWalked(physicalRow: number, prop: CellProp): boolean {
    let props = this.#rows.get(physicalRow);

    if (props?.has(prop)) {
      return false;
    }

    if (props === undefined) {
      props = new Set();
      this.#rows.set(physicalRow, props);
    }

    props.add(prop);

    return true;
  }

  /**
   * Forgets every source: a source walked twice costs one walk, a source kept on a wrong row would skip one.
   */
  clear() {
    this.#rows.clear();
  }
}

/**
 * The digits a difference is rounded to, so binary floating-point noise is not shown as a change.
 */
const DELTA_PRECISION = 12;

/**
 * Tells whether a value is a finite number.
 *
 * @param {*} value The value.
 * @returns {boolean}
 */
function isFiniteNumber(value: unknown): value is number {
  return typeof value === 'number' && Number.isFinite(value);
}

/**
 * Describes the change between two numbers.
 *
 * @param {*} committed The committed value.
 * @param {*} current The value the cell shows now.
 * @returns {object|null} The direction and the size of the change, or `null` unless both are finite numbers
 * that differ.
 */
export function toImpactDelta(
  committed: unknown,
  current: unknown,
): { direction: 'up' | 'down'; amount: number } | null {
  if (!isFiniteNumber(committed) || !isFiniteNumber(current)) {
    return null;
  }

  const delta = Number((current - committed).toPrecision(DELTA_PRECISION));
  const scale = Math.max(Math.abs(committed), Math.abs(current));

  // The difference of two close numbers keeps the noise of their last digits: compare it with their size.
  if (delta === 0 || Math.abs(delta) <= scale * Number.EPSILON * 4) {
    return null;
  }

  return { direction: delta > 0 ? 'up' : 'down', amount: Math.abs(delta) };
}

/**
 * Tells whether a dependent shows the value it had before the changes. Two finite numbers are compared as
 * `toImpactDelta()` compares them, so floating-point noise is not a change; anything else by `Object.is()`: a
 * formula value is a primitive, and a `valueGetter` that returns a new object on every call cannot be compared,
 * so it counts as changed while its row holds a pending precedent.
 *
 * @param {*} committed The committed value.
 * @param {*} current The value the cell shows now.
 * @returns {boolean}
 */
export function isSameImpactValue(committed: unknown, current: unknown): boolean {
  if (isFiniteNumber(committed) && isFiniteNumber(current)) {
    return toImpactDelta(committed, current) === null;
  }

  return Object.is(committed, current);
}
