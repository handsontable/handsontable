import 'handsontable/plugins/columnSorting/sortService';
import { positionComparator } from 'handsontable/plugins/columnSorting/rootComparator';
import 'handsontable/plugins/columnSorting/columnSorting';
import { WORKER_SORT_SOURCE } from 'handsontable/plugins/columnSorting/workerSort';

const MINSTD_MULTIPLIER = 16807;
const MINSTD_MODULUS = 2147483647;

/**
 * A seeded pseudo-random generator (MINSTD), so a failing trial reproduces.
 *
 * @param {number} seed The seed.
 * @returns {Function} A generator returning a float in `[0, 1)`.
 */
function createRandom(seed) {
  let state = seed % MINSTD_MODULUS;

  return () => {
    state = (state * MINSTD_MULTIPLIER) % MINSTD_MODULUS;

    return (state - 1) / (MINSTD_MODULUS - 1);
  };
}

const VALUE_POOL = [
  null, undefined, '', ' ', 0, 1, -3, 2.5, 10, '1', '10', '2.5', '0x10', '3abc',
  'alpha', 'Alpha', 'zeta', 'Delta', true, false, NaN,
];
const TEXT_POOL = ['pear', 'Apple', 'apple', 'fig', '', null, 'Fig', 'banana', 'pear', undefined, 'cherry'];
const NUMBER_POOL = [5, 1, 1, -2, 3.5, '7', '', null, 12, 0, undefined, 3.5, 'abc', 100];
const TURKISH_POOL = [
  'İstanbul', 'istanbul', 'Istanbul', 'ıstanbul', 'IZMIR', 'izmir', 'ızmır', 'Ankara', 'ankara', '', null,
];
const ROW_COUNT = 40;

/**
 * Runs the worker source against a stand-in for the worker's global and returns what it posted.
 *
 * @param {object} message The message the worker receives.
 * @returns {object} The message the worker posted back.
 */
function runWorker(message) {
  const posted = [];
  const fakeSelf = {
    postMessage(answer) {
      posted.push(answer);
    },
  };

  /* eslint-disable-next-line no-new-func */
  new Function('self', WORKER_SORT_SOURCE)(fakeSelf);
  fakeSelf.onmessage({ data: message });

  return posted[0];
}

/**
 * Sorts the positions of a column on the main thread, the way a default sort does.
 *
 * @param {Array} values The values of the column.
 * @param {string} order The sort order.
 * @param {object} columnMeta The meta of the column.
 * @returns {number[]} The positions in sorted order.
 */
function sortOnMainThread(values, order, columnMeta) {
  const positions = values.map((_, position) => position);

  positions.sort(positionComparator([order], [columnMeta], [values]));

  return positions;
}

describe('ColumnSorting -> the source of the sort worker', () => {
  it.each([
    ['text', 'mixed values under the default compare function', VALUE_POOL, {}, undefined],
    ['text', 'text with empties and ties', TEXT_POOL, {}, undefined],
    ['text', 'text under a locale that changes lowercasing', TURKISH_POOL, { locale: 'tr-TR' }, 'tr-TR'],
    ['numeric', 'numbers with empties and ties', NUMBER_POOL, { type: 'numeric' }, undefined],
    ['numeric', 'mixed values in a numeric column', VALUE_POOL, { type: 'numeric' }, undefined],
  ])('should give the order of the main thread sort for a %s column: %s', (kind, _label, pool, typeMeta, locale) => {
    const random = createRandom(24680);
    const mismatches = [];

    for (let trial = 0; trial < 40; trial += 1) {
      [true, false].forEach((sortEmptyCells) => {
        ['asc', 'desc'].forEach((order) => {
          const values = Array.from({ length: ROW_COUNT }, () => pool[Math.floor(random() * pool.length)]);
          const rowIndexes = Int32Array.from(values, (_, position) => (position * 3) + 1);
          const expected = sortOnMainThread(values, order, { ...typeMeta, columnSorting: { sortEmptyCells } })
            .map(position => rowIndexes[position]);
          const answer = runWorker({
            id: trial,
            columns: [{ values, order, kind, sortEmptyCells, locale }],
            rowIndexes,
          });

          if (answer.id !== trial || JSON.stringify(Array.from(answer.rowIndexes)) !== JSON.stringify(expected)) {
            mismatches.push(`trial ${trial} ${order}/sortEmptyCells=${sortEmptyCells}: ${JSON.stringify(values)}`);
          }
        });
      });
    }

    expect(mismatches).toEqual([]);
  });

  it('should really reorder the rows, and answer with the row indexes it was given', () => {
    const answer = runWorker({
      id: 7,
      columns: [{ values: ['b', '', 'a', 'B', 'c'], order: 'asc', kind: 'text', sortEmptyCells: false }],
      rowIndexes: Int32Array.from([10, 11, 12, 13, 14]),
    });

    expect(answer.id).toBe(7);
    expect(answer.rowIndexes).toBeInstanceOf(Int32Array);
    expect(Array.from(answer.rowIndexes)).toEqual([12, 10, 13, 14, 11]);
  });

  it('should keep ties in the order they came in, for both orders', () => {
    const column = { values: [2, 1, 2, 1, 2], kind: 'numeric', sortEmptyCells: false };
    const rowIndexes = Int32Array.from([0, 1, 2, 3, 4]);

    expect(Array.from(runWorker({ id: 1, columns: [{ ...column, order: 'asc' }], rowIndexes }).rowIndexes))
      .toEqual([1, 3, 0, 2, 4]);
    expect(Array.from(runWorker({ id: 2, columns: [{ ...column, order: 'desc' }], rowIndexes }).rowIndexes))
      .toEqual([0, 2, 4, 1, 3]);
  });

  it('should answer with an error, not throw, when the message cannot be sorted', () => {
    const answer = runWorker({ id: 3, columns: [], rowIndexes: Int32Array.from([0, 1]) });

    expect(answer.id).toBe(3);
    expect(typeof answer.error).toBe('string');
    expect(answer.rowIndexes).toBeUndefined();
  });
});
