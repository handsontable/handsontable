import Handsontable from 'handsontable/base';
import { registerCellType, DateCellType, NumericCellType } from 'handsontable/cellTypes';
import { registerPlugin } from 'handsontable/plugins';
import { ColumnSorting } from 'handsontable/plugins/columnSorting';
import { MultiColumnSorting } from 'handsontable/plugins/multiColumnSorting';
import { WORKER_SORT_SOURCE } from 'handsontable/plugins/columnSorting/workerSort';
import { TEST_LICENSE_KEY } from '../../../../../test/helpers/licenseKey';

jest.mock('handsontable/core/gridHold/gridHold', () => ({
  ...jest.requireActual('handsontable/core/gridHold/gridHold'),
  HEAVY_WORK_ROW_COUNT: 4,
}));

registerPlugin(ColumnSorting);
registerPlugin(MultiColumnSorting);
registerCellType(DateCellType);
registerCellType(NumericCellType);

const DATA = [['r1', 'pear'], ['r2', 'Apple'], ['r3', 'fig'], ['r4', ''], ['r5', 'banana'], ['r6', 'apple']];
const SORTED_ASC = ['r2', 'r6', 'r5', 'r3', 'r1', 'r4'];
const UNSORTED = ['r1', 'r2', 'r3', 'r4', 'r5', 'r6'];

/**
 * A stand-in for `Worker` that keeps what it was sent and answers only when the test says so. The answer
 * comes from the real worker source.
 */
class FakeWorker {
  static instances = [];

  posted = [];
  terminated = false;
  onmessage = null;
  onerror = null;

  constructor(url) {
    this.url = url;
    FakeWorker.instances.push(this);
  }

  postMessage(message) {
    this.posted.push(message);
  }

  terminate() {
    this.terminated = true;
  }

  /**
   * Sorts the last message with the real worker source and hands the answer to the client.
   */
  answer() {
    const fakeSelf = {
      postMessage: (data) => {
        this.onmessage?.({ data });
      },
    };

    /* eslint-disable-next-line no-new-func */
    new Function('self', WORKER_SORT_SOURCE)(fakeSelf);
    fakeSelf.onmessage({ data: this.posted[this.posted.length - 1] });
  }

  /**
   * Answers the last message with an error, as the worker does when it cannot sort.
   */
  answerWithError() {
    this.onmessage?.({ data: { id: this.posted[this.posted.length - 1].id, error: 'failed' } });
  }
}

/**
 * Lets the promise callbacks that wait for the worker's answer run.
 *
 * @returns {Promise<void>}
 */
async function settle() {
  for (let turn = 0; turn < 5; turn += 1) {
    await Promise.resolve();
  }
}

describe('ColumnSorting -> a sort the user starts with the worker sort on', () => {
  let container;
  let hot;
  let hadCreateObjectURL;

  beforeEach(() => {
    container = document.createElement('div');
    document.body.appendChild(container);
    FakeWorker.instances = [];
    window.Worker = FakeWorker;
    hadCreateObjectURL = typeof window.URL.createObjectURL === 'function';
    window.URL.createObjectURL = () => 'blob:sort-worker';
    window.URL.revokeObjectURL = () => {};
  });

  afterEach(() => {
    hot?.destroy();
    hot = null;
    container.remove();
    delete window.Worker;

    if (!hadCreateObjectURL) {
      delete window.URL.createObjectURL;
      delete window.URL.revokeObjectURL;
    }
  });

  /**
   * Builds a grid of six rows with the worker sort on.
   *
   * @param {object} [overrides] Settings merged over the defaults.
   * @returns {object} The sorting plugin.
   */
  function buildGrid(overrides = {}) {
    hot = new Handsontable(container, {
      data: DATA.map(row => row.slice()),
      columnSorting: true,
      licenseKey: TEST_LICENSE_KEY,
      ...overrides,
    });

    const plugin = hot.getPlugin(overrides.multiColumnSorting ? 'multiColumnSorting' : 'columnSorting');

    plugin._setWorkerSort(true);

    return plugin;
  }

  /**
   * Reads the first column top to bottom, as the grid shows it.
   *
   * @returns {Array}
   */
  function rowOrder() {
    return hot.getDataAtCol(0);
  }

  it('should keep the rows and the grid on hold until the worker answers, then apply the order', async() => {
    const plugin = buildGrid();
    const beforeColumnSort = jest.fn();
    const afterColumnSort = jest.fn();

    hot.addHook('beforeColumnSort', beforeColumnSort);
    hot.addHook('afterColumnSort', afterColumnSort);
    plugin.sortByUser({ column: 1, sortOrder: 'asc' }, 1);

    const [worker] = FakeWorker.instances;

    expect(worker.posted).toHaveLength(1);
    expect(worker.posted[0].columns).toEqual([{
      values: ['pear', 'Apple', 'fig', '', 'banana', 'apple'],
      order: 'asc',
      kind: 'text',
      sortEmptyCells: false,
      locale: undefined,
    }]);
    expect(Array.from(worker.posted[0].rowIndexes)).toEqual([0, 1, 2, 3, 4, 5]);
    expect(hot.isOnHold()).toBe(true);
    expect(plugin._isWorkerSortRunning()).toBe(true);
    expect(rowOrder()).toEqual(UNSORTED);
    expect(plugin.getSortConfig()).toEqual([]);
    expect(beforeColumnSort).toHaveBeenCalledTimes(1);
    expect(afterColumnSort).not.toHaveBeenCalled();

    worker.answer();
    await settle();

    expect(rowOrder()).toEqual(SORTED_ASC);
    expect(plugin.getSortConfig()).toEqual([{ column: 1, sortOrder: 'asc' }]);
    expect(hot.isOnHold()).toBe(false);
    expect(plugin._isWorkerSortRunning()).toBe(false);
    expect(beforeColumnSort).toHaveBeenCalledTimes(1);
    expect(afterColumnSort).toHaveBeenCalledTimes(1);
  });

  it('should give the order of the main thread sort, and go back to the start order on a clear', async() => {
    const plugin = buildGrid();

    plugin.sortByUser({ column: 1, sortOrder: 'desc' }, 1);
    FakeWorker.instances[0].answer();
    await settle();

    const workerOrder = rowOrder();

    plugin.clearSort();

    expect(rowOrder()).toEqual(UNSORTED);

    plugin._setWorkerSort(false);
    plugin.sortByUser({ column: 1, sortOrder: 'desc' }, 1);

    expect(rowOrder()).toEqual(workerOrder);
    expect(workerOrder).not.toEqual(UNSORTED);
  });

  it('should drop an answer that arrives after the data changed, and end the hold', async() => {
    const plugin = buildGrid();
    const afterColumnSort = jest.fn();

    hot.addHook('afterColumnSort', afterColumnSort);
    plugin.sortByUser({ column: 1, sortOrder: 'asc' }, 1);
    hot.setDataAtCell(0, 1, 'zebra');
    FakeWorker.instances[0].answer();
    await settle();

    expect(rowOrder()).toEqual(UNSORTED);
    expect(plugin.getSortConfig()).toEqual([]);
    expect(afterColumnSort).not.toHaveBeenCalled();
    expect(hot.isOnHold()).toBe(false);
    expect(plugin._isWorkerSortRunning()).toBe(false);
  });

  it('should drop an answer that arrives after a sort made through the API', async() => {
    const plugin = buildGrid();

    plugin.sortByUser({ column: 1, sortOrder: 'asc' }, 1);
    plugin.sort({ column: 0, sortOrder: 'desc' });
    FakeWorker.instances[0].answer();
    await settle();

    expect(rowOrder()).toEqual(['r6', 'r5', 'r4', 'r3', 'r2', 'r1']);
    expect(plugin.getSortConfig()).toEqual([{ column: 0, sortOrder: 'desc' }]);
    expect(hot.isOnHold()).toBe(false);
  });

  it('should keep the rows, end the hold and stop the worker on a cancel', async() => {
    const plugin = buildGrid();

    plugin.sortByUser({ column: 1, sortOrder: 'asc' }, 1);

    const [worker] = FakeWorker.instances;

    expect(plugin._cancelWorkerSort()).toBe(true);
    expect(worker.terminated).toBe(true);
    expect(hot.isOnHold()).toBe(false);
    expect(plugin._isWorkerSortRunning()).toBe(false);

    worker.answer();
    await settle();

    expect(rowOrder()).toEqual(UNSORTED);
    expect(plugin.getSortConfig()).toEqual([]);
    expect(plugin._cancelWorkerSort()).toBe(false);
  });

  it('should start a new worker for the sort that follows a cancel', async() => {
    const plugin = buildGrid();

    plugin.sortByUser({ column: 1, sortOrder: 'asc' }, 1);
    plugin._cancelWorkerSort();
    plugin.sortByUser({ column: 1, sortOrder: 'asc' }, 1);

    expect(FakeWorker.instances).toHaveLength(2);

    FakeWorker.instances[1].answer();
    await settle();

    expect(rowOrder()).toEqual(SORTED_ASC);
  });

  it('should sort on the main thread when the worker answers with an error', async() => {
    const plugin = buildGrid();
    const beforeColumnSort = jest.fn();

    hot.addHook('beforeColumnSort', beforeColumnSort);
    plugin.sortByUser({ column: 1, sortOrder: 'asc' }, 1);
    FakeWorker.instances[0].answerWithError();
    await settle();

    expect(rowOrder()).toEqual(SORTED_ASC);
    expect(plugin.getSortConfig()).toEqual([{ column: 1, sortOrder: 'asc' }]);
    expect(beforeColumnSort).toHaveBeenCalledTimes(1);
    expect(hot.isOnHold()).toBe(false);
  });

  it('should sort on the main thread at once when the page has no `Worker`', () => {
    delete window.Worker;

    const plugin = buildGrid();

    plugin.sortByUser({ column: 1, sortOrder: 'asc' }, 1);

    expect(rowOrder()).toEqual(SORTED_ASC);
    expect(plugin._isWorkerSortRunning()).toBe(false);
    expect(hot.isOnHold()).toBe(false);
  });

  it('should sort on the main thread at once when the page refuses the worker', () => {
    window.Worker = class {
      constructor() {
        throw new Error('Refused by the content security policy');
      }
    };

    const plugin = buildGrid();

    plugin.sortByUser({ column: 1, sortOrder: 'asc' }, 1);

    expect(rowOrder()).toEqual(SORTED_ASC);
    expect(plugin._isWorkerSortRunning()).toBe(false);
  });

  it('should not start the worker when `beforeColumnSort` cancels the sort', () => {
    const plugin = buildGrid();

    hot.addHook('beforeColumnSort', () => false);
    plugin.sortByUser({ column: 1, sortOrder: 'asc' }, 1);

    expect(FakeWorker.instances[0]?.posted ?? []).toEqual([]);
    expect(rowOrder()).toEqual(UNSORTED);
    expect(hot.isOnHold()).toBe(false);
  });

  it.each([
    ['the switch is off', {}, plugin => plugin._setWorkerSort(false)],
    ['the column has its own compare function', {
      columns: [{}, {
        columnSorting: {
          compareFunctionFactory: order => (a, b) => (order === 'asc' ? 1 : -1) * String(a).localeCompare(String(b)),
        },
      }],
    }, () => {}],
    ['the column sorts as a date', { columns: [{}, { type: 'date' }] }, () => {}],
    ['the grid keeps spare rows', { minSpareRows: 1 }, () => {}],
    ['the grid is below the row count of heavy work', { data: DATA.slice(0, 3).map(row => row.slice()) }, () => {}],
  ])('should sort on the main thread, with no worker, when %s', (_label, settings, prepare) => {
    const plugin = buildGrid(settings);

    prepare(plugin);
    plugin.sortByUser({ column: 1, sortOrder: 'asc' }, 1);

    expect(FakeWorker.instances).toHaveLength(0);
    expect(plugin._isWorkerSortRunning()).toBe(false);
    expect(plugin.getSortConfig()).toEqual([{ column: 1, sortOrder: 'asc' }]);
  });

  it('should send a numeric column to the numeric comparator of the worker', async() => {
    const plugin = buildGrid({
      data: [['r1', 5], ['r2', 1], ['r3', null], ['r4', 12], ['r5', 1], ['r6', -2]],
      columns: [{}, { type: 'numeric' }],
    });

    plugin.sortByUser({ column: 1, sortOrder: 'asc' }, 1);

    const [worker] = FakeWorker.instances;

    expect(worker.posted[0].columns[0].kind).toBe('numeric');

    worker.answer();
    await settle();

    expect(rowOrder()).toEqual(['r6', 'r2', 'r5', 'r1', 'r4', 'r3']);
  });

  it('should keep MultiColumnSorting on the main thread', () => {
    const plugin = buildGrid({ columnSorting: false, multiColumnSorting: true });

    plugin.sortByUser({ column: 1, sortOrder: 'asc' }, 1);

    expect(FakeWorker.instances).toHaveLength(0);
    expect(rowOrder()).toEqual(SORTED_ASC);
  });

  it('should keep `sort()` synchronous while the worker sort is on', () => {
    const plugin = buildGrid();

    plugin.sort({ column: 1, sortOrder: 'asc' });

    expect(FakeWorker.instances).toHaveLength(0);
    expect(rowOrder()).toEqual(SORTED_ASC);
  });

  it('should end the hold and stop the worker when the plugin is turned off during the wait', async() => {
    const plugin = buildGrid();

    plugin.sortByUser({ column: 1, sortOrder: 'asc' }, 1);

    const [worker] = FakeWorker.instances;

    hot.updateSettings({ columnSorting: false });

    expect(worker.terminated).toBe(true);
    expect(hot.isOnHold()).toBe(false);

    worker.answer();
    await settle();

    expect(rowOrder()).toEqual(UNSORTED);
  });
});
