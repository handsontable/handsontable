import Handsontable from 'handsontable';

const hot = new Handsontable(container, {});

hot.selectCell(0, 'name');
hot?.selectCell(0, 'name', 2, 'city', false);
hot.addHook('afterInit', function() {
  this.selectCell(1, 'id');
});
