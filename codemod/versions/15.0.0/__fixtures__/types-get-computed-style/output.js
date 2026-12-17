import Handsontable from 'handsontable';

// TODO(handsontable-codemod 15.0.0/ns-dom-get-computed-style): Call window.getComputedStyle(element) instead, because 15.0 removed...
const width = Handsontable.dom.getComputedStyle(document.body).width;

// TODO(handsontable-codemod 15.0.0/ns-dom-get-computed-style): Call window.getComputedStyle(element) instead, because 15.0 removed...
const read = Handsontable.dom.getComputedStyle;

export { width, read };
