import Handsontable from 'handsontable';

const dataProvider = { fetchRows: fetchFromServer };
const hot = new Handsontable(document.querySelector('#grid'), { dataProvider });

// Options that Handsontable 19.0 leaves alone on a server-backed grid.
hot.updateSettings({ colHeaders: true });
hot.updateSettings({ readOnly: true, afterChange: onChange });

const layout = { colHeaders: true };

// An argument that is a name the tool cannot prove unchanged is reported, and so is every call that passes a spread.
// A call that passes one of the keys, or that the tool cannot read.
hot.updateSettings({ pagination: { pageSize: 10 } });
hot.updateSettings({ ...layout, filters: true });
hot.updateSettings(nextSettings());
hot.updateSettings(layout);

const changed = { colHeaders: true };

changed.columns = [];
hot.updateSettings(changed);
