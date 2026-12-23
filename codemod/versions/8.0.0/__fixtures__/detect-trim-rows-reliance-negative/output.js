import Handsontable from 'handsontable';

const hot = new Handsontable(el, { data, filters: true, trimRows: true });

hot.getPlugin('trimRows').trimRow(2);
