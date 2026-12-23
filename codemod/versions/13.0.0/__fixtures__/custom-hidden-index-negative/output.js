import Handsontable from 'handsontable';

const hot = new Handsontable(document.body, {});

hot.rowIndexMapper.getNearestNotHiddenIndex(0, 1, true);
hot.columnIndexMapper.getVisualFromPhysicalIndex(1);
getFirstNotHiddenIndexes(0, 1);
