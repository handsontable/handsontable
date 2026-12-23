import Handsontable from 'handsontable';

const chart = { rowOffset: 2 };

export const hot = new Handsontable(el, { data });
export const sum = chart.rowOffset + hot.countRows();
