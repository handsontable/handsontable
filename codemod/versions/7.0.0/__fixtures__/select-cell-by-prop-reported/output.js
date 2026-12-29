import Handsontable from 'handsontable';

const hot = new Handsontable(container, {});
// TODO(handsontable-codemod 7.0.0/select-cell-by-prop): Call selectCell() with the same arguments instead, because 7.0 removed selectCellByProp(). See https://handsontable.com/docs/javascript-data-grid/migration-from-6.2-to-7.0#selectcellbyprop-is-removed
const { selectCellByProp } = hot;
// TODO(handsontable-codemod 7.0.0/select-cell-by-prop): Call selectCell() with the same arguments instead, because 7.0 removed selectCellByProp(). See https://handsontable.com/docs/javascript-data-grid/migration-from-6.2-to-7.0#selectcellbyprop-is-removed
const select = hot.selectCellByProp;

// TODO(handsontable-codemod 7.0.0/select-cell-by-prop): Call selectCell() with the same arguments instead, because 7.0 removed selectCellByProp(). See https://handsontable.com/docs/javascript-data-grid/migration-from-6.2-to-7.0#selectcellbyprop-is-removed
hot['selectCellByProp'](0, 'name');

export function focus(grid) {
  // TODO(handsontable-codemod 7.0.0/select-cell-by-prop): Call selectCell() with the same arguments instead, because 7.0 removed selectCellByProp(). See https://handsontable.com/docs/javascript-data-grid/migration-from-6.2-to-7.0#selectcellbyprop-is-removed
  grid.selectCellByProp(0, 'name');
}
