import Handsontable from 'handsontable';

const hot = new Handsontable(container, {});

hot.selectCellByProp(0, 'name');
hot?.selectCellByProp(0, 'name', 2, 'city', false);
hot.addHook('afterInit', function() {
  this.selectCellByProp(1, 'id');
});
