import Handsontable from 'handsontable';

// TODO(handsontable-codemod 9.0.0/formulas-without-engine): Pass a HyperFormula engine to the formulas option. See https://handsontable.com/docs/javascript-data-grid/migration-from-8.4-to-9.0#plugin-initialization
export const shared = { data, formulas: true };
// TODO(handsontable-codemod 9.0.0/formulas-without-engine): Pass a HyperFormula engine to the formulas option. See https://handsontable.com/docs/javascript-data-grid/migration-from-8.4-to-9.0#plugin-initialization
export const build = () => ({ data, colHeaders: true, formulas: true });

const settings = { data };

// TODO(handsontable-codemod 9.0.0/formulas-without-engine): Pass a HyperFormula engine to the formulas option. See https://handsontable.com/docs/javascript-data-grid/migration-from-8.4-to-9.0#plugin-initialization
settings.formulas = true;

const hot = new Handsontable(el, settings);

// TODO(handsontable-codemod 9.0.0/formulas-without-engine): Pass a HyperFormula engine to the formulas option. See https://handsontable.com/docs/javascript-data-grid/migration-from-8.4-to-9.0#plugin-initialization
hot.updateSettings({ formulas: true });
