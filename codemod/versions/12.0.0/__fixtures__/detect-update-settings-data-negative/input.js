import Handsontable from 'handsontable';

const hot = new Handsontable(document.body, {});
const form = { updateSettings() {} };

hot.updateSettings({ colHeaders: true });
hot.updateSettings(readSettings());
hot.loadData(rows);
form.updateSettings({ data: rows });
