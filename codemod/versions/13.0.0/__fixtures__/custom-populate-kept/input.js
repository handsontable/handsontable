import Handsontable from 'handsontable';

const hot = new Handsontable(document.body, {});

export function fill(grid, args) {
  hot.populateFromArray(0, 0, [['a']], 2, 2, 'fill', 'overwrite', 'down', readDeltas());
  hot.populateFromArray(0, 0, [['a']], 2, 2, 'fill', 'overwrite', 'down' /* the fill direction */);
  hot.populateFromArray(...args);
  grid.populateFromArray(0, 0, [['a']], 2, 2, 'fill', 'overwrite', 'down');
}
