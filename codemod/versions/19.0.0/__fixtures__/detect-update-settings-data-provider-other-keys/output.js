import Handsontable from 'handsontable';

const dataProvider = { fetchRows: fetchFromServer };
const hot = new Handsontable(document.querySelector('#grid'), { dataProvider });

// Options that Handsontable 19.0 leaves alone on a server-backed grid.
hot.updateSettings({ colHeaders: true });
hot.updateSettings({ readOnly: true, afterChange: onChange });

const layout = { colHeaders: true };

// An argument that is a name the tool cannot prove unchanged is reported, and so is every call that passes a spread.
// A call that passes one of the keys, or that the tool cannot read.
// TODO(handsontable-codemod 19.0.0/update-settings-data-provider): Check what this updateSettings() call expects from a grid with a dataProvider. See https://handsontable.com/docs/javascript-data-grid/migration-from-18.1-to-19.0#updatesettings-keeps-the-rows-of-a-server-backed-grid
hot.updateSettings({ pagination: { pageSize: 10 } });
// TODO(handsontable-codemod 19.0.0/update-settings-data-provider): Check what this updateSettings() call expects from a grid with a dataProvider. See https://handsontable.com/docs/javascript-data-grid/migration-from-18.1-to-19.0#updatesettings-keeps-the-rows-of-a-server-backed-grid
hot.updateSettings({ ...layout, filters: true });
// TODO(handsontable-codemod 19.0.0/update-settings-data-provider): Check what this updateSettings() call expects from a grid with a dataProvider. See https://handsontable.com/docs/javascript-data-grid/migration-from-18.1-to-19.0#updatesettings-keeps-the-rows-of-a-server-backed-grid
hot.updateSettings(nextSettings());
// TODO(handsontable-codemod 19.0.0/update-settings-data-provider): Check what this updateSettings() call expects from a grid with a dataProvider. See https://handsontable.com/docs/javascript-data-grid/migration-from-18.1-to-19.0#updatesettings-keeps-the-rows-of-a-server-backed-grid
hot.updateSettings(layout);

const changed = { colHeaders: true };

changed.columns = [];
// TODO(handsontable-codemod 19.0.0/update-settings-data-provider): Check what this updateSettings() call expects from a grid with a dataProvider. See https://handsontable.com/docs/javascript-data-grid/migration-from-18.1-to-19.0#updatesettings-keeps-the-rows-of-a-server-backed-grid
hot.updateSettings(changed);
