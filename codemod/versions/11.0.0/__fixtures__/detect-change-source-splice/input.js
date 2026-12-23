import Handsontable from 'handsontable';

export const hot = new Handsontable(document.body, {
  afterChange(changes, source) {
    if (source === 'spliceRow') {
      log(changes[0]);
    }

    if (source === 'spliceCol') {
      log(changes[0]);
    }
  },
});
