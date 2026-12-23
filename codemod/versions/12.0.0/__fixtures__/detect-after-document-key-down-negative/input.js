import Handsontable from 'handsontable';

export const hot = new Handsontable(document.body, {
  beforeKeyDown: event => log(event.key),
});
