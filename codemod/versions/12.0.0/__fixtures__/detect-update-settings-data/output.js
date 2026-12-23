import Handsontable from 'handsontable';

const hot = new Handsontable(document.body, {});
const next = { data: rows, colHeaders: true };

// TODO(handsontable-codemod 12.0.0/update-settings-data): Check whether this call must also reset the state of the grid. See https://handsontable.com/docs/javascript-data-grid/migration-from-11.1-to-12.0#verify-your-updatesettings-calls
hot.updateSettings({ data: rows });
// TODO(handsontable-codemod 12.0.0/update-settings-data): Check whether this call must also reset the state of the grid. See https://handsontable.com/docs/javascript-data-grid/migration-from-11.1-to-12.0#verify-your-updatesettings-calls
hot.updateSettings(next);
// TODO(handsontable-codemod 12.0.0/update-settings-data): Check whether this call must also reset the state of the grid. See https://handsontable.com/docs/javascript-data-grid/migration-from-11.1-to-12.0#verify-your-updatesettings-calls
export const load = grid => grid.updateSettings({ data: [] });
