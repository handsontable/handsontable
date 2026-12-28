import Handsontable from 'handsontable';

const hot = new Handsontable(container, {
  trimRows: [1],
  beforeTrimRow() {},
  afterHideRows() {},
});
const other = { note: 'afterTrimRow' };
