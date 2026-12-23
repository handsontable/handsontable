import Handsontable from 'handsontable';

const hot = new Handsontable(document.body, {});

export function find(row, step, start, mapper) {
  // TODO(handsontable-codemod 13.0.0/get-first-not-hidden-index): Replace this call with getNearestNotHiddenIndex(), because 13.0 removed getFirstNotHiddenIndex(). See https://handsontable.com/docs/javascript-data-grid/migration-from-12.4-to-13.0#change-from-getfirstnothiddenindex-to-getnearestnothiddenindex
  hot.rowIndexMapper.getFirstNotHiddenIndex(row, 1, true, start);
  // TODO(handsontable-codemod 13.0.0/get-first-not-hidden-index): Replace this call with getNearestNotHiddenIndex(), because 13.0 removed getFirstNotHiddenIndex(). See https://handsontable.com/docs/javascript-data-grid/migration-from-12.4-to-13.0#change-from-getfirstnothiddenindex-to-getnearestnothiddenindex
  hot.rowIndexMapper.getFirstNotHiddenIndex(row, step);
  // TODO(handsontable-codemod 13.0.0/get-first-not-hidden-index): Replace this call with getNearestNotHiddenIndex(), because 13.0 removed getFirstNotHiddenIndex(). See https://handsontable.com/docs/javascript-data-grid/migration-from-12.4-to-13.0#change-from-getfirstnothiddenindex-to-getnearestnothiddenindex
  hot.rowIndexMapper.getFirstNotHiddenIndex(0, 1, true, next());
  // TODO(handsontable-codemod 13.0.0/get-first-not-hidden-index): Replace this call with getNearestNotHiddenIndex(), because 13.0 removed getFirstNotHiddenIndex(). See https://handsontable.com/docs/javascript-data-grid/migration-from-12.4-to-13.0#change-from-getfirstnothiddenindex-to-getnearestnothiddenindex
  hot.rowIndexMapper.getFirstNotHiddenIndex(5, -1, true, 4);
  // TODO(handsontable-codemod 13.0.0/get-first-not-hidden-index): Replace this call with getNearestNotHiddenIndex(), because 13.0 removed getFirstNotHiddenIndex(). See https://handsontable.com/docs/javascript-data-grid/migration-from-12.4-to-13.0#change-from-getfirstnothiddenindex-to-getnearestnothiddenindex
  mapper.getFirstNotHiddenIndex(row, 1);
}
