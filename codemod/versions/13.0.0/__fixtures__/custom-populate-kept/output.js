import Handsontable from 'handsontable';

const hot = new Handsontable(document.body, {});

export function fill(grid, args) {
  // TODO(handsontable-codemod 13.0.0/populate-from-array-arguments): Pass at most seven arguments to populateFromArray(), because 13.0 removed direction and deltas... See https://handsontable.com/docs/javascript-data-grid/migration-from-12.4-to-13.0#remove-direction-and-deltas-from-your-populatefromarray-calls
  hot.populateFromArray(0, 0, [['a']], 2, 2, 'fill', 'overwrite', 'down', readDeltas());
  // TODO(handsontable-codemod 13.0.0/populate-from-array-arguments): Pass at most seven arguments to populateFromArray(), because 13.0 removed direction and deltas... See https://handsontable.com/docs/javascript-data-grid/migration-from-12.4-to-13.0#remove-direction-and-deltas-from-your-populatefromarray-calls
  hot.populateFromArray(0, 0, [['a']], 2, 2, 'fill', 'overwrite', 'down' /* the fill direction */);
  // TODO(handsontable-codemod 13.0.0/populate-from-array-arguments): Pass at most seven arguments to populateFromArray(), because 13.0 removed direction and deltas... See https://handsontable.com/docs/javascript-data-grid/migration-from-12.4-to-13.0#remove-direction-and-deltas-from-your-populatefromarray-calls
  hot.populateFromArray(...args);
  // TODO(handsontable-codemod 13.0.0/populate-from-array-arguments): Pass at most seven arguments to populateFromArray(), because 13.0 removed direction and deltas... See https://handsontable.com/docs/javascript-data-grid/migration-from-12.4-to-13.0#remove-direction-and-deltas-from-your-populatefromarray-calls
  grid.populateFromArray(0, 0, [['a']], 2, 2, 'fill', 'overwrite', 'down');
}
