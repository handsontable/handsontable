import { type Locator } from '@playwright/test';
import { GridHoldPage } from './GridHoldPage';

export interface WorkerCounts {
  started: number;
  posted: number;
  terminated: number;
  heldAnswers: number;
}

/**
 * Page object for the experimental worker sort of ColumnSorting, on the on-hold state fixture (12,000 rows
 * of text). It can keep the answers of the sort worker back, so a test decides when a sort ends.
 */
export class WorkerSortPage extends GridHoldPage {
  /**
   * The label of a column header, which sorts the column on a click.
   *
   * @param {string} label The text of the header.
   * @returns {Locator}
   */
  headerLabel(label: string): Locator {
    return this.page.locator('.ht_clone_top thead span.colHeader').getByText(label, { exact: true });
  }

  /**
   * Turns the worker sort of the ColumnSorting plugin on or off.
   *
   * @param {boolean} enabled `true` to turn it on.
   */
  async setWorkerSort(enabled: boolean): Promise<void> {
    await this.page.evaluate((isEnabled) => {
      (window as any).hot.getPlugin('columnSorting')._setWorkerSort(isEnabled);
    }, enabled);
  }

  /**
   * Wraps the page's `Worker`, so every answer of a worker started after this call waits until
   * `releaseWorkerAnswers()`. The wrapper also counts the workers started, the messages sent to them and
   * the workers terminated.
   */
  async holdWorkerAnswers(): Promise<void> {
    await this.page.evaluate(() => {
      const win = window as any;
      const NativeWorker = win.Worker;

      win.__workerSort = { started: 0, posted: 0, terminated: 0, held: [], isHolding: true };
      win.Worker = class {
        onmessage: ((event: MessageEvent) => void) | null = null;
        onerror: ((event: ErrorEvent) => void) | null = null;
        worker: Worker;

        constructor(url: string) {
          win.__workerSort.started += 1;
          this.worker = new NativeWorker(url);
          this.worker.onmessage = (event: MessageEvent) => {
            if (win.__workerSort.isHolding) {
              win.__workerSort.held.push(() => this.onmessage?.(event));
            } else {
              this.onmessage?.(event);
            }
          };
          this.worker.onerror = (event: ErrorEvent) => this.onerror?.(event);
        }

        postMessage(message: unknown): void {
          win.__workerSort.posted += 1;
          this.worker.postMessage(message);
        }

        terminate(): void {
          win.__workerSort.terminated += 1;
          this.worker.terminate();
        }
      };
    });
  }

  /**
   * Hands the answers kept back so far to the grid, and lets every later answer through.
   */
  async releaseWorkerAnswers(): Promise<void> {
    await this.page.evaluate(() => {
      const state = (window as any).__workerSort;

      state.isHolding = false;
      state.held.splice(0).forEach((deliver: () => void) => deliver());
    });
  }

  /**
   * What the wrapped `Worker` saw so far.
   *
   * @returns {Promise<WorkerCounts>}
   */
  async workerCounts(): Promise<WorkerCounts> {
    return this.page.evaluate(() => {
      const state = (window as any).__workerSort;

      return {
        started: state.started,
        posted: state.posted,
        terminated: state.terminated,
        heldAnswers: state.held.length,
      };
    });
  }

  /**
   * Whether a worker sort waits for its answer.
   *
   * @returns {Promise<boolean>}
   */
  async isWorkerSortRunning(): Promise<boolean> {
    return this.page.evaluate(() => (window as any).hot.getPlugin('columnSorting')._isWorkerSortRunning());
  }

  /**
   * Stops the worker sort that waits for its answer.
   *
   * @returns {Promise<boolean>} `true` when a sort was stopped.
   */
  async cancelWorkerSort(): Promise<boolean> {
    return this.page.evaluate(() => (window as any).hot.getPlugin('columnSorting')._cancelWorkerSort());
  }

  /**
   * The sort configuration of the grid.
   *
   * @returns {Promise<Array<{ column: number, sortOrder: string }>>}
   */
  async sortConfig(): Promise<Array<{ column: number, sortOrder: string }>> {
    return this.page.evaluate(() => (window as any).hot.getPlugin('columnSorting').getSortConfig());
  }

  /**
   * Clears the sort through the API.
   */
  async clearSort(): Promise<void> {
    await this.page.evaluate(() => (window as any).hot.getPlugin('columnSorting').clearSort());
  }

  /**
   * The physical row behind every visual row, top to bottom.
   *
   * @returns {Promise<number[]>}
   */
  async rowOrder(): Promise<number[]> {
    return this.page.evaluate(() => {
      const { hot } = window as any;

      return Array.from({ length: hot.countRows() }, (_, row) => hot.toPhysicalRow(row));
    });
  }

  /**
   * The values of one column in the first rows the grid shows.
   *
   * @param {number} column The visual column.
   * @param {number} count The number of rows to read.
   * @returns {Promise<unknown[]>}
   */
  async firstValues(column: number, count: number): Promise<unknown[]> {
    return this.page.evaluate(([col, rows]) => {
      const { hot } = window as any;

      return Array.from({ length: rows }, (_, row) => hot.getDataAtCell(row, col));
    }, [column, count]);
  }
}
