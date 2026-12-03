import { WORKER_SORT_SOURCE } from './workerSource';

/**
 * One sorted column as the sort worker receives it.
 */
export interface WorkerSortColumn {
  values: unknown[];
  order: 'asc' | 'desc';
  kind: 'text' | 'numeric';
  sortEmptyCells: boolean;
  locale?: string;
}

/**
 * The work the sort worker receives: the sorted column and the row indexes its values belong to.
 */
export interface WorkerSortPayload {
  columns: WorkerSortColumn[];
  rowIndexes: Int32Array;
}

interface PendingSort {
  resolve: (rowIndexes: Int32Array) => void;
  reject: (error: Error) => void;
}

type WorkerWindow = Window & typeof globalThis;

/**
 * Starts the sort worker from a Blob URL on first use and matches its answers to the sorts that wait
 * for them. A page that does not allow a worker from a Blob URL (a content security policy without
 * `worker-src blob:`, or no `Worker` at all) makes the client report itself as not available, and the
 * caller then sorts on the main thread.
 */
export class WorkerSortClient {
  /**
   * The window of the grid.
   */
  #rootWindow: WorkerWindow;
  /**
   * The running worker.
   */
  #worker: Worker | null = null;
  /**
   * The Blob URL the running worker was started from.
   */
  #workerUrl: string | null = null;
  /**
   * `true` once the page refused the worker.
   */
  #isUnavailable = false;
  /**
   * The sorts that wait for an answer, by the id sent with them.
   */
  #pendingSorts: Map<number, PendingSort> = new Map();
  /**
   * The id of the last sort sent.
   */
  #lastSortId = 0;

  /**
   * @param {Window} rootWindow The window of the grid, which owns the `Worker`, `Blob`, and `URL` to use.
   */
  constructor(rootWindow: Window) {
    this.#rootWindow = rootWindow as WorkerWindow;
  }

  /**
   * Tells whether a sort can be sent to the worker, starting the worker when it does not run yet.
   *
   * @returns {boolean}
   */
  isAvailable(): boolean {
    return this.#getWorker() !== null;
  }

  /**
   * Sorts in the worker.
   *
   * @param {WorkerSortPayload} payload The sorted column and its row indexes.
   * @returns {Promise<Int32Array>} The row indexes in sorted order. Rejects when the worker is not
   * available, cannot take the values, fails, or is terminated before it answers.
   */
  sort(payload: WorkerSortPayload): Promise<Int32Array> {
    const worker = this.#getWorker();

    if (worker === null) {
      return Promise.reject(new Error('The sort worker is not available.'));
    }

    this.#lastSortId += 1;

    const id = this.#lastSortId;

    return new Promise((resolve, reject) => {
      this.#pendingSorts.set(id, { resolve, reject });

      try {
        worker.postMessage({ id, columns: payload.columns, rowIndexes: payload.rowIndexes });

      } catch (error) {
        this.#pendingSorts.delete(id);
        reject(error instanceof Error ? error : new Error(String(error)));
      }
    });
  }

  /**
   * Stops the worker and rejects every sort that waits for it. The next sort starts a new worker.
   */
  terminate(): void {
    this.#stopWorker();
    this.#rejectPendingSorts(new Error('The sort worker was terminated.'));
  }

  /**
   * Returns the running worker, or starts one. Answers `null` when the page does not allow it.
   *
   * @returns {Worker|null}
   */
  #getWorker(): Worker | null {
    if (this.#worker !== null || this.#isUnavailable) {
      return this.#worker;
    }

    const { Worker: WorkerConstructor, Blob: BlobConstructor, URL: urlApi } = this.#rootWindow;

    if (typeof WorkerConstructor !== 'function' || typeof BlobConstructor !== 'function' ||
        typeof urlApi?.createObjectURL !== 'function') {
      this.#isUnavailable = true;

      return null;
    }

    try {
      this.#workerUrl = urlApi.createObjectURL(new BlobConstructor([WORKER_SORT_SOURCE], { type: 'text/javascript' }));
      this.#worker = new WorkerConstructor(this.#workerUrl);
      this.#worker.onmessage = this.#onMessage;
      this.#worker.onerror = this.#onError;

    } catch {
      this.#stopWorker();
      this.#isUnavailable = true;
    }

    return this.#worker;
  }

  /**
   * Stops the worker and frees its Blob URL.
   */
  #stopWorker(): void {
    if (this.#worker !== null) {
      this.#worker.onmessage = null;
      this.#worker.onerror = null;
      this.#worker.terminate();
      this.#worker = null;
    }

    if (this.#workerUrl !== null) {
      this.#rootWindow.URL.revokeObjectURL(this.#workerUrl);
      this.#workerUrl = null;
    }
  }

  /**
   * Rejects every sort that waits for an answer.
   *
   * @param {Error} error The reason.
   */
  #rejectPendingSorts(error: Error): void {
    const pendingSorts = Array.from(this.#pendingSorts.values());

    this.#pendingSorts.clear();
    pendingSorts.forEach(({ reject }) => reject(error));
  }

  /**
   * Hands an answer of the worker to the sort that waits for it.
   *
   * @param {MessageEvent} event The message of the worker.
   */
  #onMessage = (event: MessageEvent): void => {
    const { id, rowIndexes, error } = event.data as { id: number, rowIndexes?: Int32Array, error?: string };
    const pendingSort = this.#pendingSorts.get(id);

    if (pendingSort === undefined) {
      return;
    }

    this.#pendingSorts.delete(id);

    if (rowIndexes === undefined) {
      pendingSort.reject(new Error(error ?? 'The sort worker failed.'));

    } else {
      pendingSort.resolve(rowIndexes);
    }
  };

  /**
   * A worker that failed to start or threw outside a sort is not used again: the page most likely
   * blocks it, and every later sort would wait for the same failure.
   *
   * @param {ErrorEvent} event The error of the worker.
   */
  #onError = (event: ErrorEvent): void => {
    event.preventDefault?.();
    this.#stopWorker();
    this.#isUnavailable = true;
    this.#rejectPendingSorts(new Error(event.message || 'The sort worker failed.'));
  };
}
