import Handsontable from 'handsontable';

export const hot = new Handsontable(el, {
  data,
  // TODO(handsontable-codemod 8.0.0/hidden-index-hooks): Replace this hook, because 8.0 removed it. See https://handsontable.com/docs/javascript-data-grid/migration-from-7.4-to-8.0#handsontables-hiddenrow-and-hiddencolumn-hooks
  hiddenRow(index) {
    return index;
  },
  // TODO(handsontable-codemod 8.0.0/hidden-index-hooks): Replace this hook, because 8.0 removed it. See https://handsontable.com/docs/javascript-data-grid/migration-from-7.4-to-8.0#handsontables-hiddenrow-and-hiddencolumn-hooks
  hiddenColumn: index => index,
});

// TODO(handsontable-codemod 8.0.0/hidden-index-hooks): Replace this hook, because 8.0 removed it. See https://handsontable.com/docs/javascript-data-grid/migration-from-7.4-to-8.0#handsontables-hiddenrow-and-hiddencolumn-hooks
hot.addHook('hiddenColumn', index => index);
