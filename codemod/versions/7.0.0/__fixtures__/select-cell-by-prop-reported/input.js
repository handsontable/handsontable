import Handsontable from 'handsontable';

const hot = new Handsontable(container, {});
const { selectCellByProp } = hot;
const select = hot.selectCellByProp;

hot['selectCellByProp'](0, 'name');

export function focus(grid) {
  grid.selectCellByProp(0, 'name');
}
