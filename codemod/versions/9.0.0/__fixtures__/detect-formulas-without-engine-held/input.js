import Handsontable from 'handsontable';

export const shared = { data, formulas: true };
export const build = () => ({ data, colHeaders: true, formulas: true });

const settings = { data };

settings.formulas = true;

const hot = new Handsontable(el, settings);

hot.updateSettings({ formulas: true });
