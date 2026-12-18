import Handsontable from 'handsontable';

const hot = new Handsontable(document.getElementById('grid'), {});
// TODO(handsontable-codemod 16.0.0/root-element-reads): Check that this code does not expect your container. See https://handsontable.com/docs/javascript-data-grid/migration-from-15.3-to-16.0#introducing-the-new-dom-structure
const { id } = hot.rootElement;
// TODO(handsontable-codemod 16.0.0/root-element-reads): Check that this code does not expect your container. See https://handsontable.com/docs/javascript-data-grid/migration-from-15.3-to-16.0#introducing-the-new-dom-structure
const parent = hot.rootElement.parentNode;

// TODO(handsontable-codemod 16.0.0/root-element-reads): Check that this code does not expect your container. See https://handsontable.com/docs/javascript-data-grid/migration-from-15.3-to-16.0#introducing-the-new-dom-structure
const { rootElement, rootWindow } = hot;

export { id, parent, rootElement, rootWindow };
