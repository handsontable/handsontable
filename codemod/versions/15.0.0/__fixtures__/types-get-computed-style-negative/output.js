import Handsontable from 'handsontable';

const width = window.getComputedStyle(document.body).width;
const height = Handsontable.dom.outerHeight(document.body);

export { width, height };
