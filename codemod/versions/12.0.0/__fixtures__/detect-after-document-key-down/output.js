import Handsontable from 'handsontable';

const hot = new Handsontable(document.body, {
  // TODO(handsontable-codemod 12.0.0/after-document-key-down): Check whether this hook must see the keys pressed in a menu. See https://handsontable.com/docs/javascript-data-grid/migration-from-11.1-to-12.0#adjust-to-the-afterdocumentkeydown-changes
  afterDocumentKeyDown: event => log(event.key),
});

// TODO(handsontable-codemod 12.0.0/after-document-key-down): Check whether this hook must see the keys pressed in a menu. See https://handsontable.com/docs/javascript-data-grid/migration-from-11.1-to-12.0#adjust-to-the-afterdocumentkeydown-changes
hot.addHook('afterDocumentKeyDown', event => log(event.key));
