import Handsontable from 'handsontable';

const hot = new Handsontable(document.body, {});
const mapper = hot.columnIndexMapper;

hot.rowIndexMapper.getFirstNotHiddenIndex(0, 1, true, 1);
mapper.getFirstNotHiddenIndex(4, -1);
export const next = row => hot.rowIndexMapper.getFirstNotHiddenIndex(row, 1, true, row - 1);
export const one = (row, start) => hot.rowIndexMapper.getFirstNotHiddenIndex(row, 1, false, start);
export const back = row => hot.rowIndexMapper.getFirstNotHiddenIndex(row, -1, true);
