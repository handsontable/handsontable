import Handsontable from 'handsontable';

export const hot = new Handsontable(el, {
  data,
  // TODO(handsontable-codemod 8.0.0/skip-length-cache): Remove the skipLengthCache hook, because 8.0 never calls it. See https://handsontable.com/docs/javascript-data-grid/migration-from-7.4-to-8.0#removals
  skipLengthCache(index) {
    return index;
  },
});

// TODO(handsontable-codemod 8.0.0/skip-length-cache): Remove the skipLengthCache hook, because 8.0 never calls it. See https://handsontable.com/docs/javascript-data-grid/migration-from-7.4-to-8.0#removals
hot.addHook('skipLengthCache', index => index);
