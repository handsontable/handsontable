import Handsontable from 'handsontable';

const hot = new Handsontable(document.getElementById('grid'), {});
const { id } = hot.rootElement;
const parent = hot.rootElement.parentNode;

const { rootElement, rootWindow } = hot;

export { id, parent, rootElement, rootWindow };
