import Handsontable from 'handsontable';

const hot = new Handsontable(document.body, {
  afterDocumentKeyDown: event => log(event.key),
});

hot.addHook('afterDocumentKeyDown', event => log(event.key));
