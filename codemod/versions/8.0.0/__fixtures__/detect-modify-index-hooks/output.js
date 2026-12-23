import Handsontable from 'handsontable';

export const hot = new Handsontable(el, {
  data,
  // TODO(handsontable-codemod 8.0.0/modify-index-hooks): Replace this hook, because 8.0 never calls it. See https://handsontable.com/docs/javascript-data-grid/migration-from-7.4-to-8.0#modifyrow-unmodifyrow-modifycol-unmodifycol
  modifyRow(index) {
    return index;
  },
  // TODO(handsontable-codemod 8.0.0/modify-index-hooks): Replace this hook, because 8.0 never calls it. See https://handsontable.com/docs/javascript-data-grid/migration-from-7.4-to-8.0#modifyrow-unmodifyrow-modifycol-unmodifycol
  unmodifyRow: index => index,
});

// TODO(handsontable-codemod 8.0.0/modify-index-hooks): Replace this hook, because 8.0 never calls it. See https://handsontable.com/docs/javascript-data-grid/migration-from-7.4-to-8.0#modifyrow-unmodifyrow-modifycol-unmodifycol
hot.addHook('modifyCol', index => index);
