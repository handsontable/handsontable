import Handsontable from 'handsontable';

const hot = new Handsontable(el, { data });

// hot.getSourceData()[0][0] = 'A1';
export const first = hot.getSourceData()[0][0] === 'A1';
export const names = hot.getSourceData().map(row => row.name);
export const last = hot.getSourceDataAtRow(2).total >= 3;
export const copy = hot.getSourceData();
