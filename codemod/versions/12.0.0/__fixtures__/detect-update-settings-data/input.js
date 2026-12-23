import Handsontable from 'handsontable';

const hot = new Handsontable(document.body, {});
const next = { data: rows, colHeaders: true };

hot.updateSettings({ data: rows });
hot.updateSettings(next);
export const load = grid => grid.updateSettings({ data: [] });
