/**
 * The source of the sort worker, kept as text so the bundles can start it from a Blob URL with no file
 * of its own. It is text, never a stringified function: the compiler may add helpers to a function body
 * that do not exist inside a worker.
 *
 * The worker answers one kind of message, `{ id, columns, rowIndexes }`, where `columns[0]` holds the
 * `values` of the only sorted column in the order of `rowIndexes`, its `order` (`asc` or `desc`), its
 * `kind` (`text` or `numeric`), `sortEmptyCells`, and the `locale` to lowercase with (left out when the
 * locale does not change lowercasing). It posts `{ id, rowIndexes }` back, an `Int32Array` of the same
 * row indexes in sorted order, or `{ id, error }`.
 *
 * The two comparators repeat `sortFunction/default.ts` (the `prepareValues()` and `compare()` pair) and
 * `sortFunction/numeric.ts` branch for branch, and the sort is the same stable `Array.prototype.sort`
 * over positions that `ColumnSorting#sortRowPositions` runs. A change to either compare function has to
 * be made here too; `__tests__/workerSort/workerSource.unit.js` compares the two orders.
 */
export const WORKER_SORT_SOURCE = `'use strict';

function isEmptyValue(value) {
  return value === null || value === '' || value === undefined;
}

function createTextComparator(column, count) {
  var values = column.values;
  var locale = column.locale;
  var isAscending = column.order === 'asc';
  var sortEmptyCells = column.sortEmptyCells;
  var normalizedValues = new Array(count);
  var emptyFlags = new Uint8Array(count);
  var notANumberFlags = new Uint8Array(count);
  var numbers = new Float64Array(count);

  for (var row = 0; row < count; row++) {
    var value = values[row];
    var normalizedValue = value;

    if (typeof value === 'boolean') {
      normalizedValue = Number(value);

    } else if (typeof value === 'string') {
      normalizedValue = locale ? value.toLocaleLowerCase(locale) : value.toLowerCase();
    }

    normalizedValues[row] = normalizedValue;

    if (isEmptyValue(normalizedValue)) {
      emptyFlags[row] = 1;

    } else if (isNaN(normalizedValue)) {
      notANumberFlags[row] = 1;

    } else {
      numbers[row] = parseFloat(String(normalizedValue));
    }
  }

  return function(index, nextIndex) {
    var first = normalizedValues[index];
    var second = normalizedValues[nextIndex];

    if (first === second) {
      return 0;
    }

    if (emptyFlags[index] === 1) {
      if (emptyFlags[nextIndex] === 1) {
        return 0;
      }

      if (sortEmptyCells) {
        return isAscending ? -1 : 1;
      }

      return 1;
    }

    if (emptyFlags[nextIndex] === 1) {
      if (sortEmptyCells) {
        return isAscending ? 1 : -1;
      }

      return -1;
    }

    var firstIsNaN = notANumberFlags[index] === 1;
    var secondIsNaN = notANumberFlags[nextIndex] === 1;

    if (firstIsNaN && !secondIsNaN) {
      return isAscending ? 1 : -1;
    }

    if (!firstIsNaN && secondIsNaN) {
      return isAscending ? -1 : 1;
    }

    var a = firstIsNaN ? first : numbers[index];
    var b = firstIsNaN ? second : numbers[nextIndex];

    if (a < b) {
      return isAscending ? -1 : 1;
    }

    if (a > b) {
      return isAscending ? 1 : -1;
    }

    return 0;
  };
}

function createNumericComparator(column, count) {
  var values = column.values;
  var isAscending = column.order === 'asc';
  var sortEmptyCells = column.sortEmptyCells;
  var parsedValues = new Float64Array(count);
  var emptyFlags = new Uint8Array(count);

  for (var row = 0; row < count; row++) {
    parsedValues[row] = parseFloat(values[row]);
    emptyFlags[row] = isEmptyValue(values[row]) ? 1 : 0;
  }

  return function(index, nextIndex) {
    var first = parsedValues[index];
    var second = parsedValues[nextIndex];

    if (first === second || (first !== first && second !== second)) {
      return 0;
    }

    if (sortEmptyCells) {
      if (emptyFlags[index] === 1) {
        return isAscending ? -1 : 1;
      }

      if (emptyFlags[nextIndex] === 1) {
        return isAscending ? 1 : -1;
      }
    }

    if (first !== first) {
      return 1;
    }

    if (second !== second) {
      return -1;
    }

    if (first < second) {
      return isAscending ? -1 : 1;
    }

    if (first > second) {
      return isAscending ? 1 : -1;
    }

    return 0;
  };
}

self.onmessage = function(event) {
  var message = event.data;

  try {
    var rowIndexes = message.rowIndexes;
    var count = rowIndexes.length;
    var column = message.columns[0];
    var comparator = column.kind === 'numeric' ?
      createNumericComparator(column, count) : createTextComparator(column, count);
    var positions = [];

    for (var position = 0; position < count; position++) {
      positions.push(position);
    }

    positions.sort(comparator);

    var sortedRowIndexes = new Int32Array(count);

    for (var index = 0; index < count; index++) {
      sortedRowIndexes[index] = rowIndexes[positions[index]];
    }

    self.postMessage({ id: message.id, rowIndexes: sortedRowIndexes }, [sortedRowIndexes.buffer]);

  } catch (error) {
    self.postMessage({ id: message.id, error: String(error && error.message ? error.message : error) });
  }
};
`;
