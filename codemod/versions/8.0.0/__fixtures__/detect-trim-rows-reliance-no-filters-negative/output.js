import Handsontable from 'handsontable';

export const trim = (hot, row) => hot.getPlugin('trimRows').trimRow(row);

new Handsontable(el, { data });
