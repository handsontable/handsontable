import { cloneConfig, sameConfig, type PivotConfig } from '../../engine';

/**
 * What a draft needs from the outside world: the applied config, the pivot switch, and the raw
 * grid's filter conditions (`filters.exportConditions()` / `importConditions()` + `filter()`).
 */
export interface DraftPort {
  getConfig(): PivotConfig;
  setConfig(config: PivotConfig): void;
  isPivotOn(): boolean;
  enablePivot(): void;
  exportFilters(): unknown[];
  importFilters(conditions: unknown[]): void;
}

/**
 * Compares filter conditions (plain data; configs use `sameConfig`).
 */
const same = (a: unknown, b: unknown): boolean => JSON.stringify(a) === JSON.stringify(b);
const hasFields = ({ rows, columns, values }: PivotConfig): boolean => rows.length + columns.length + values.length > 0;

/**
 * One open "Configure pivot" dialog: a draft copy of the config, plus a snapshot of the raw grid's
 * filters. Filters apply live (the preview reads the filtered rows), so Cancel restores the snapshot
 * and Apply keeps them. Once applied or canceled the session is closed and ignores further calls.
 */
export class DraftSession {
  /**
   * What the session reads and writes.
   *
   * @type {DraftPort}
   */
  #port: DraftPort;
  /**
   * The draft config.
   *
   * @type {PivotConfig}
   */
  #draft: PivotConfig;
  /**
   * The filters the session opened with.
   *
   * @type {Array}
   */
  #filterSnapshot: unknown[];
  /**
   * Whether the session was applied or canceled.
   *
   * @type {boolean}
   */
  #closed = false;

  /**
   * @param {DraftPort} port What the session reads and writes.
   */
  constructor(port: DraftPort) {
    this.#port = port;
    this.#draft = port.getConfig();
    this.#filterSnapshot = structuredClone(port.exportFilters());
  }

  /**
   * The current draft. Treat it as read-only; change it through `edit()`.
   */
  get draft(): PivotConfig {
    return this.#draft;
  }

  /**
   *
   */
  get closed(): boolean {
    return this.#closed;
  }

  /**
   * Replaces the draft.
   */
  edit(next: PivotConfig): void {
    if (!this.#closed) {
      this.#draft = cloneConfig(next);
    }
  }

  /**
   * True when Apply would change something: the draft differs from the applied config, the filters
   * changed since open, or the pivot is off and the draft has fields to show.
   */
  canApply(): boolean {
    if (this.#closed) {
      return false;
    }

    return !sameConfig(this.#draft, this.#port.getConfig())
      || this.#filtersChanged()
      || (!this.#port.isPivotOn() && hasFields(this.#draft));
  }

  /**
   * Applies the draft, keeps the filters, and closes the session. It turns the pivot on only when it
   * is off and the draft has a field (the `applyChange` rule): an empty layout keeps the pivot as it is.
   */
  apply(): void {
    if (this.#closed) {
      return;
    }

    this.#closed = true;
    this.#port.setConfig(this.#draft);

    if (!this.#port.isPivotOn() && hasFields(this.#draft)) {
      this.#port.enablePivot();
    }
  }

  /**
   * Discards the draft, restores the filters from the snapshot, and closes the session.
   */
  cancel(): void {
    if (this.#closed) {
      return;
    }

    this.#closed = true;

    if (this.#filtersChanged()) {
      this.#port.importFilters(structuredClone(this.#filterSnapshot));
    }
  }

  /**
   *
   */
  #filtersChanged(): boolean {
    return !same(this.#port.exportFilters(), this.#filterSnapshot);
  }
}
