import Handsontable from 'handsontable';

const hot = new Handsontable(document.body, {
  beforeChange: changes => check(changes),
  afterSetDataAtCell: changes => log(changes),
});

hot.addHook('afterSetDataAtRowProp', changes => log(changes));
