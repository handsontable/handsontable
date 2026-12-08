import { RECORDS_FIELD, type Aggregation } from './types';

export interface Accumulator {
  records: number;
  nonEmpty: number;
  numeric: number;
  sum: number;
  min: number;
  max: number;
}

/**
 * Creates an empty accumulator.
 */
export function createAccumulator(): Accumulator {
  return { records: 0, nonEmpty: 0, numeric: 0, sum: 0, min: Infinity, max: -Infinity };
}

/**
 * Tells whether a value counts as empty (null, undefined, or an empty string).
 */
export function isEmptyValue(value: unknown): boolean {
  return value === null || value === undefined || value === '';
}

/**
 * Converts a finite number or numeric string to a number, otherwise returns null.
 */
export function toNumber(value: unknown): number | null {
  if (typeof value === 'number') {
    return Number.isFinite(value) ? value : null;
  }

  if (typeof value === 'string' && value.trim() !== '') {
    const parsed = Number(value);

    return Number.isFinite(parsed) ? parsed : null;
  }

  return null;
}

/**
 * Adds one source value to an accumulator.
 */
export function accumulate(acc: Accumulator, value: unknown): void {
  acc.records += 1;

  if (!isEmptyValue(value)) {
    acc.nonEmpty += 1;
  }

  const n = toNumber(value);

  if (n !== null) {
    acc.numeric += 1;
    acc.sum += n;
    acc.min = Math.min(acc.min, n);
    acc.max = Math.max(acc.max, n);
  }
}

/**
 * Reads the final aggregate. Returns null when nothing was accumulated or no numeric value exists.
 * Distinct Count, Median, Min/Max of a date field, Product, StdDev, and Var are read from the sparse
 * value store (`valueStore.ts`) instead, so only the values that use them pay for them; this returns
 * null for Distinct Count, Median, Product, StdDev, and Var.
 */
export function finalize(acc: Accumulator | undefined, aggregation: Aggregation, field: string): number | null {
  if (!acc || acc.records === 0) {
    return null;
  }

  if (aggregation === 'count') {
    return field === RECORDS_FIELD ? acc.records : acc.nonEmpty;
  }

  if (aggregation === 'countNumbers') {
    return acc.numeric;
  }

  if (acc.numeric === 0) {
    return null;
  }

  switch (aggregation) {
    case 'sum': return acc.sum;
    case 'avg': return acc.sum / acc.numeric;
    case 'min': return acc.min;
    case 'max': return acc.max;
    default: return null;
  }
}

/**
 * Rounds a number to 12 significant digits, so values that display equal compare equal (a StdDev of
 * `0.8000000000000114` and `0.8`). Ranks and value-sort ties compare through it; the cells keep the
 * exact number.
 */
export function withoutNoise(value: number): number {
  return Number.isFinite(value) ? Number(value.toPrecision(12)) : value;
}
