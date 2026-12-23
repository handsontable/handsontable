import Handsontable from 'handsontable';

const hot = new Handsontable(document.body, {});
const mapper = hot.rowIndexMapper;

mapper.getNearestNotHiddenIndex(0, 1, false);
// TODO(handsontable-codemod 13.0.0/get-first-not-hidden-index): Replace this call with getNearestNotHiddenIndex(), because 13.0 removed getFirstNotHiddenIndex(). See https://handsontable.com/docs/javascript-data-grid/migration-from-12.4-to-13.0#change-from-getfirstnothiddenindex-to-getnearestnothiddenindex
mapper.getFirstNotHiddenIndex(0, 1, 1);
// TODO(handsontable-codemod 13.0.0/get-first-not-hidden-index): Replace this call with getNearestNotHiddenIndex(), because 13.0 removed getFirstNotHiddenIndex(). See https://handsontable.com/docs/javascript-data-grid/migration-from-12.4-to-13.0#change-from-getfirstnothiddenindex-to-getnearestnothiddenindex
mapper.getFirstNotHiddenIndex(0, 1, both, 1);
