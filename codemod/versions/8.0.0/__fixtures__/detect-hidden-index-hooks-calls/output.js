import Handsontable from 'handsontable';

const hot = new Handsontable(el, { data });

// TODO(handsontable-codemod 8.0.0/hidden-index-hooks): Replace this hook, because 8.0 removed it. See https://handsontable.com/docs/javascript-data-grid/migration-from-7.4-to-8.0#handsontables-hiddenrow-and-hiddencolumn-hooks
Handsontable.hooks.add('hiddenRow', row => row === 1, hot);
// TODO(handsontable-codemod 8.0.0/hidden-index-hooks): Replace this hook, because 8.0 removed it. See https://handsontable.com/docs/javascript-data-grid/migration-from-7.4-to-8.0#handsontables-hiddenrow-and-hiddencolumn-hooks
export const isHidden = row => hot.runHooks('hiddenRow', row);
// TODO(handsontable-codemod 8.0.0/hidden-index-hooks): Replace this hook, because 8.0 removed it. See https://handsontable.com/docs/javascript-data-grid/migration-from-7.4-to-8.0#handsontables-hiddenrow-and-hiddencolumn-hooks
hot.addHookOnce('hiddenColumn', column => column === 2);
