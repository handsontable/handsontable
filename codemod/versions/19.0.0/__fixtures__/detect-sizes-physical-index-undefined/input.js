import Handsontable from 'handsontable';

new Handsontable(document.querySelector('#a'), { data: [[1]], colWidths: undefined, rowHeights: undefined });

// `undefined` is the value that means no size, unless a declaration of the file takes the name.
function make(undefined) {
  return new Handsontable(document.querySelector('#b'), { data: [[1]], minRowHeights: undefined });
}

export { make };
