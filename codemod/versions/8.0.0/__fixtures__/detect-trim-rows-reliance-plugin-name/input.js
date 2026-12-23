import Handsontable from 'handsontable';

const hot = new Handsontable(el, { data, nestedRows: true });

hot.getPlugin('TrimRows').trimRow(2);
