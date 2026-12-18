import Handsontable from 'handsontable';

const container = document.getElementById('grid');
const hot = new Handsontable(container, {});

// hot.rootElement was the container
export const options = { rootElement: container };
export const doc = hot.rootDocument;
export const other = hot.rootElementName;
