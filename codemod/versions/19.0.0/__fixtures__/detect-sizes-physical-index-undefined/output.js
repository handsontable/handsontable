import Handsontable from 'handsontable';

new Handsontable(document.querySelector('#a'), { data: [[1]], colWidths: undefined, rowHeights: undefined });

// `undefined` is the value that means no size, unless a declaration of the file takes the name.
function make(undefined) {
  // TODO(handsontable-codemod 19.0.0/sizes-physical-index): Check what this size variable holds, because the tool could not follow it to an array or a... See https://handsontable.com/docs/javascript-data-grid/migration-from-18.1-to-19.0#colwidths-rowheights-and-minrowheights-address-columns-and-rows-by-physical-index
  return new Handsontable(document.querySelector('#b'), { data: [[1]], minRowHeights: undefined });
}

export { make };
