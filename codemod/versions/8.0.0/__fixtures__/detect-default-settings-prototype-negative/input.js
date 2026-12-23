import Handsontable from 'handsontable';

// new Handsontable.DefaultSettings() throws an error.
export const width = Handsontable.DefaultSettings.colWidths;
export const render = Handsontable.prototype.render;
