import Handsontable from 'handsontable';

export const hot = new Handsontable(document.body, {
  afterSetDataAtCell: changes => log(changes),
  afterChange: changes => log(changes),
});
