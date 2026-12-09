import { summarizeFilter, valuesForLabels, type SourceRow } from '../engine';
import type { FiltersPort, RawFieldFilter } from './controller';

/**
 * One kept by-value filter: the field and the raw values it keeps (blanks as `''`).
 */
export interface SheetFilterEntry {
  field: string;
  values: unknown[];
}

/**
 * What the filters ask their owner for.
 */
export interface SheetFiltersOptions {
  /**
   * Returns every source row of the pivot.
   */
  readRows(): SourceRow[];
  /**
   * Called after the filters changed, the way the source grid's `afterFilter` is.
   */
  onChange(): void;
}

/**
 * Reads a cell value the way a by-value filter compares it: `null` and `undefined` as `''`.
 *
 * @param {*} value The cell value.
 * @returns {*}
 */
function comparable(value: unknown): unknown {
  return value === null || value === undefined ? '' : value;
}

/**
 * The filters of a pivot shown in a sheet tab of its own. Its source sheet is not loaded while the
 * pivot tab is active, so the Filters plugin of the grid cannot hold them: the pivot keeps by-value
 * filters itself and applies them when it reads the source rows. There is no filter by condition:
 * `openFilter()` opens nothing.
 */
export class SheetFilters implements FiltersPort {
  /**
   * The callbacks of the owner.
   */
  #options: SheetFiltersOptions;
  /**
   * The values each filtered field keeps.
   */
  #kept = new Map<string, Set<unknown>>();

  /**
   * @param {SheetFiltersOptions} options The callbacks of the owner.
   * @param {SheetFilterEntry[]} [entries] The filters to start with.
   */
  constructor(options: SheetFiltersOptions, entries: SheetFilterEntry[] = []) {
    this.#options = options;
    this.#load(entries);
  }

  /**
   * Tells whether a source row passes every filter.
   *
   * @param {SourceRow} row The source row.
   * @returns {boolean}
   */
  passes(row: SourceRow): boolean {
    for (const [field, values] of this.#kept) {
      if (!values.has(comparable((row as Record<string, unknown>)[field]))) {
        return false;
      }
    }

    return true;
  }

  /**
   * Returns each filtered field with its chip summary.
   *
   * @returns {Array<{ field: string, summary: string }>}
   */
  getFilteredFields(): { field: string; summary: string }[] {
    return [...this.#kept.entries()].map(([field, values]) => ({
      field,
      summary: summarizeFilter(
        { operation: 'conjunction', conditions: [{ name: 'by_value', args: [[...values]] }] },
        () => new Set(this.getColumnValues(field).map(comparable)).size,
      ),
    }));
  }

  /**
   * Returns the by-value filter of a field, or `null`.
   *
   * @param {string} field The field key.
   * @returns {RawFieldFilter|null}
   */
  getFieldFilter(field: string): RawFieldFilter | null {
    const values = this.#kept.get(field);

    return values ? { kind: 'values', values: [...values] } : null;
  }

  /**
   * Keeps the rows whose display label of `field` is in `keep`, or removes the filter (`null`).
   *
   * @param {string} field The field key.
   * @param {string[]|null} keep The display labels to keep.
   */
  setFieldFilter(field: string, keep: string[] | null): void {
    this.setFieldValues(field, keep === null ? null : valuesForLabels(this.getColumnValues(field), keep));
  }

  /**
   * Returns the raw values of a field over every source row.
   *
   * @param {string} field The field key.
   * @returns {unknown[]}
   */
  getColumnValues(field: string): unknown[] {
    return this.#options.readRows().map(row => (row as Record<string, unknown>)[field]);
  }

  /**
   * Keeps exactly the raw `values` of a field, or removes its filter (`null`).
   *
   * @param {string} field The field key.
   * @param {unknown[]|null} values The raw values to keep.
   */
  setFieldValues(field: string, values: unknown[] | null): void {
    if (values === null) {
      if (!this.#kept.delete(field)) {
        return;
      }
    } else {
      this.#kept.set(field, new Set(values.map(comparable)));
    }

    this.#options.onChange();
  }

  /**
   * Opens nothing: a pivot in a tab of its own has no filter by condition.
   */
  openFilter(): void {}

  /**
   * Removes the filter of a field.
   *
   * @param {string} field The field key.
   */
  clearFilter(field: string): void {
    this.setFieldValues(field, null);
  }

  /**
   * Removes every filter.
   */
  clearAllFilters(): void {
    if (this.#kept.size > 0) {
      this.#kept.clear();
      this.#options.onChange();
    }
  }

  /**
   * Returns the filters as plain data.
   *
   * @returns {SheetFilterEntry[]}
   */
  exportConditions(): SheetFilterEntry[] {
    return [...this.#kept.entries()].map(([field, values]) => ({ field, values: [...values] }));
  }

  /**
   * Replaces the filters with exported ones.
   *
   * @param {unknown[]} entries The result of `exportConditions()`.
   */
  importConditions(entries: unknown[]): void {
    this.#load(entries as SheetFilterEntry[]);
    this.#options.onChange();
  }

  /**
   * Replaces the kept values without telling the owner.
   *
   * @param {SheetFilterEntry[]} entries The filters.
   */
  #load(entries: SheetFilterEntry[]): void {
    this.#kept = new Map(entries.map(({ field, values }) => [field, new Set(values.map(comparable))]));
  }
}
