import { toNumber } from './aggregations';
import { valueReader } from './dateGroups';
import { BLANK, toLabelKey, type LabelKey } from './labels';
import type { Aggregation, FieldDescriptor, ValueSpec } from './types';

/**
 * The values the flat accumulator cannot answer: Distinct Count and Median need the source values
 * themselves, Min/Max of a date field the winning row's value, and Product, StdDev, and Var running
 * numbers of their own (`moments`; kept off the flat accumulator so a config without them does not pay
 * for them on every value). Only these get a store entry per group and slot.
 */
export type StoreKind = 'distinct' | 'median' | 'dateMin' | 'dateMax' | 'moments';

/**
 * The numeric values of a group and slot, in a growing buffer, sorted once at finalize.
 */
export interface NumberList {
  values: Float64Array;
  length: number;
}

/**
 * The winning date of a group and slot: its time (`NaN` until a date is seen) and the stored value.
 */
export interface DateWinner {
  time: number;
  raw: unknown;
}

/**
 * The running numbers of Product, StdDev, and Var: `[numeric count, product, mean, m2]`, where `mean`
 * and `m2` (the sum of squared deviations from the mean) follow Welford's algorithm (numerically
 * stable, unlike a running sum of squares).
 */
export type Moments = Float64Array;

export type StoreEntry = Set<LabelKey> | NumberList | DateWinner | Moments;

const INITIAL_CAPACITY = 8;

/**
 * Tells which store a value needs, or null when the flat accumulator is enough.
 */
export function storeKindOf(value: ValueSpec, fields: FieldDescriptor[]): StoreKind | null {
  switch (value.aggregation) {
    case 'distinctCount': return 'distinct';
    case 'median': return 'median';
    case 'min':
    case 'max':
      if (fields.find(f => f.key === value.field)?.kind === 'date') {
        return value.aggregation === 'min' ? 'dateMin' : 'dateMax';
      }

      return null;
    case 'product':
    case 'stdDev':
    case 'stdDevP':
    case 'var':
    case 'varP':
      return 'moments';
    default: return null;
  }
}

/**
 * Creates an empty store entry.
 */
export function createEntry(kind: StoreKind): StoreEntry {
  switch (kind) {
    case 'distinct': return new Set<LabelKey>();
    case 'median': return { values: new Float64Array(INITIAL_CAPACITY), length: 0 };
    case 'moments': return Float64Array.of(0, 1, 0, 0);
    default: return { time: NaN, raw: null };
  }
}

const ISO_DATE = /^(\d{4})-(\d{2})-(\d{2})(?:[T ](\d{2}):(\d{2})(?::(\d{2})(?:\.(\d{1,3}))?)?)?Z?$/;

/**
 * Parses a stored date value into a comparable time (milliseconds, read as UTC), or null when it is
 * not one. The engine's labels order dates as their ISO strings (`compareLabelKeys`), so only ISO
 * dates and date-times (`2024-01-10`, `2024-01-10T09:30`, `2024-01-10 09:30:15.5Z`) parse; a
 * non-existent day or time, any other format, and non-strings are skipped.
 */
export function dateTime(value: unknown): number | null {
  if (typeof value !== 'string') {
    return null;
  }

  const match = ISO_DATE.exec(value.trim());

  if (!match) {
    return null;
  }

  const [, y, mo, d, h = '0', mi = '0', s = '0', ms = '0'] = match;
  const parts = [
    Number(y), Number(mo) - 1, Number(d), Number(h), Number(mi), Number(s), Number(ms.padEnd(3, '0'))
  ] as const;
  const date = new Date(Date.UTC(...parts));

  if (date.getUTCFullYear() !== parts[0] || date.getUTCMonth() !== parts[1] || date.getUTCDate() !== parts[2]
    || date.getUTCHours() !== parts[3] || date.getUTCMinutes() !== parts[4] || date.getUTCSeconds() !== parts[5]) {
    return null;
  }

  return date.getTime();
}

/**
 * Adds a grouping key to a Distinct Count entry; `BLANK` is skipped.
 */
export function addKey(entry: Set<LabelKey>, key: LabelKey): void {
  if (key !== BLANK) {
    entry.add(key);
  }
}

/**
 * Appends a numeric value to a Median entry, growing its buffer when full.
 */
export function addNumber(entry: NumberList, n: number): void {
  if (entry.length === entry.values.length) {
    const grown = new Float64Array(entry.values.length * 2);

    grown.set(entry.values);
    entry.values = grown;
  }

  entry.values[entry.length] = n;
  entry.length += 1;
}

/**
 * Adds a numeric value to a Moments entry (product, and Welford's mean and m2).
 */
export function addMoment(entry: Moments, n: number): void {
  const count = (entry[0] as number) + 1;
  const mean = entry[2] as number;
  const delta = n - mean;
  const nextMean = mean + (delta / count);

  entry[0] = count;
  entry[1] = (entry[1] as number) * n;
  entry[2] = nextMean;
  entry[3] = (entry[3] as number) + (delta * (n - nextMean));
}

/**
 * Offers a parsed date to a Min (`isMin`) or Max entry; the first of equal dates wins.
 */
export function addDate(entry: DateWinner, time: number, raw: unknown, isMin: boolean): void {
  if (Number.isNaN(entry.time) || (isMin ? time < entry.time : time > entry.time)) {
    entry.time = time;
    entry.raw = raw;
  }
}

/**
 * Adds one source value to a store entry. The reference for the inlined steps in `tree.ts`, which
 * parse each source value once per row and call `addKey`/`addNumber`/`addMoment`/`addDate` directly.
 */
export function addToEntry(entry: StoreEntry, kind: StoreKind, value: unknown): void {
  if (kind === 'distinct') {
    addKey(entry as Set<LabelKey>, toLabelKey(value));
  } else if (kind === 'median' || kind === 'moments') {
    const n = toNumber(value);

    if (n !== null) {
      if (kind === 'median') {
        addNumber(entry as NumberList, n);
      } else {
        addMoment(entry as Moments, n);
      }
    }
  } else {
    const time = dateTime(value);

    if (time !== null) {
      addDate(entry as DateWinner, time, value, kind === 'dateMin');
    }
  }
}

/**
 * Returns the median of three numbers (the pivot of `selectNth`).
 */
function medianOfThree(a: number, b: number, c: number): number {
  if (a < b) {
    if (b < c) {
      return b;
    }

    return a < c ? c : a;
  }

  if (a < c) {
    return a;
  }

  return b < c ? c : b;
}

/**
 * Moves the `k`-th smallest of `values[0..length)` to index `k`, smaller or equal ones before it and
 * greater or equal ones after it (quickselect, Hoare partition, median-of-three pivot; O(n) on average,
 * where a full sort was most of Median's time). Returns that value.
 */
function selectNth(values: Float64Array, length: number, k: number): number {
  let left = 0;
  let right = length - 1;

  while (left < right) {
    const mid = (left + right) >> 1; // eslint-disable-line no-bitwise
    const a = values[left] as number;
    const b = values[mid] as number;
    const c = values[right] as number;
    const pivot = medianOfThree(a, b, c);
    let i = left;
    let j = right;

    while (i <= j) {
      while ((values[i] as number) < pivot) {
        i += 1;
      }

      while ((values[j] as number) > pivot) {
        j -= 1;
      }

      if (i <= j) {
        const swap = values[i] as number;

        values[i] = values[j] as number;
        values[j] = swap;
        i += 1;
        j -= 1;
      }
    }

    if (k <= j) {
      right = j;
    } else if (k >= i) {
      left = i;
    } else {
      break;
    }
  }

  return values[k] as number;
}

/**
 * Finalizes a moments entry (count, product, mean, sum of squared deviations) for the aggregation.
 */
function finalizeMoments(entry: Moments, aggregation: Aggregation): number | null {
  const [count, product, , m2] = entry as unknown as [number, number, number, number];

  if (count === 0) {
    return null;
  }

  switch (aggregation) {
    case 'product': return product;
    case 'varP': return m2 / count;
    case 'stdDevP': return Math.sqrt(m2 / count);
    case 'var': return count < 2 ? null : m2 / (count - 1);
    case 'stdDev': return count < 2 ? null : Math.sqrt(m2 / (count - 1));
    default: return null;
  }
}

/**
 * Reads the final aggregate of a store entry: the distinct count (0 when every value was empty), the
 * median, Product, StdDev, or Var (null without a numeric value; sample StdDev/Var null below two), or
 * the winning date's stored value (null without a date). Null without an entry (the cell has no source
 * rows). Reorders a Median entry in place.
 */
export function finalizeEntry(
  entry: StoreEntry | undefined, kind: StoreKind, aggregation: Aggregation
): number | string | null {
  if (!entry) {
    return null;
  }

  if (kind === 'moments') {
    return finalizeMoments(entry as Moments, aggregation);
  }

  if (kind === 'distinct') {
    return (entry as Set<LabelKey>).size;
  }

  if (kind === 'median') {
    const { values, length } = entry as NumberList;

    if (length === 0) {
      return null;
    }

    const middle = length >> 1; // eslint-disable-line no-bitwise

    if (length % 2 === 1) {
      return selectNth(values, length, middle);
    }

    const lower = selectNth(values, length, middle - 1);
    let upper = Infinity;

    // After the select, everything right of `middle - 1` is at least `lower`: the upper middle is
    // their minimum.
    for (let i = middle; i < length; i += 1) {
      upper = Math.min(upper, values[i] as number);
    }

    return (lower + upper) / 2;
  }

  const { time, raw } = entry as DateWinner;

  return Number.isNaN(time) ? null : raw as number | string;
}

/**
 * The stored values of one pivot (`aggregateTree`): reads each source row's cells for them once, then
 * adds that row to the store entries of every group and slot it touches. The same steps as
 * `addToEntry`, on cells parsed once per row. Created only when a value needs a store.
 */
export class RowStore {
  /**
   * Per value of the layout, its store kind (null: the flat accumulator only).
   */
  readonly kinds: (StoreKind | null)[];
  /**
   * Per stored value, the reader of its cell in a source row.
   */
  readonly #readers: ((row: Record<string, unknown>) => unknown)[] = [];
  /**
   * Per stored value, its store kind.
   */
  readonly #storeKinds: StoreKind[] = [];
  // This row's parsed cell per stored value: the grouping key (Distinct Count), the number (Median,
  // moments; `NaN` when not numeric), or the date time (`NaN` when unparseable) and stored value.
  /**
   * This row's grouping key per stored value (Distinct Count).
   */
  readonly #keys: LabelKey[] = [];
  /**
   * This row's number or date time per stored value (`NaN` when not numeric or unparseable).
   */
  readonly #numbers: Float64Array;
  /**
   * This row's raw value per stored value.
   */
  readonly #raws: unknown[] = [];

  /**
   * Returns the row store for the values, or null when none of them needs a store.
   */
  static for(values: ValueSpec[], fields: FieldDescriptor[]): RowStore | null {
    const kinds = values.map(value => storeKindOf(value, fields));

    return kinds.some(kind => kind !== null) ? new RowStore(values, kinds, fields) : null;
  }

  /**
   * Creates the store. Use `RowStore.for`.
   */
  private constructor(values: ValueSpec[], kinds: (StoreKind | null)[], fields: FieldDescriptor[]) {
    this.kinds = kinds;
    kinds.forEach((kind, i) => {
      if (kind !== null) {
        const field = (values[i] as ValueSpec).field;

        this.#readers.push(valueReader(fields.find(f => f.key === field), field));
        this.#storeKinds.push(kind);
      }
    });
    this.#numbers = new Float64Array(this.#storeKinds.length);
  }

  /**
   * Creates the entries of one group and slot, one per stored value.
   */
  createEntries(): StoreEntry[] {
    return this.#storeKinds.map(createEntry);
  }

  /**
   * Parses the cells of one source row for the stored values.
   */
  readRow(sourceRow: Record<string, unknown>): void {
    const kinds = this.#storeKinds;

    for (let j = 0; j < kinds.length; j += 1) {
      const cell = (this.#readers[j] as (row: Record<string, unknown>) => unknown)(sourceRow);
      const kind = kinds[j] as StoreKind;

      if (kind === 'distinct') {
        this.#keys[j] = toLabelKey(cell);
      } else if (kind === 'median' || kind === 'moments') {
        this.#numbers[j] = toNumber(cell) ?? NaN;
      } else {
        this.#numbers[j] = dateTime(cell) ?? NaN;
        this.#raws[j] = cell;
      }
    }
  }

  /**
   * Adds the row read last to the entries of one group and slot.
   */
  addRow(entries: StoreEntry[]): void {
    const kinds = this.#storeKinds;

    for (let j = 0; j < kinds.length; j += 1) {
      const kind = kinds[j] as StoreKind;
      const entry = entries[j] as StoreEntry;

      if (kind === 'distinct') {
        addKey(entry as Set<LabelKey>, this.#keys[j] as LabelKey);

        continue;
      }

      const n = this.#numbers[j] as number;

      if (Number.isNaN(n)) {
        continue;
      }

      if (kind === 'median') {
        addNumber(entry as NumberList, n);
      } else if (kind === 'moments') {
        addMoment(entry as Moments, n);
      } else {
        addDate(entry as DateWinner, n, this.#raws[j], kind === 'dateMin');
      }
    }
  }
}
