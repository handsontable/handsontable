import Handsontable from 'handsontable';

const hot = new Handsontable(document.body, { data: [[1]], colWidths: null });

hot.addHook('modifyColWidth', width => width ?? 80);
