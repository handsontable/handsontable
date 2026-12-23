import Handsontable from 'handsontable';

const hot = new Handsontable(document.body, {});
const mapper = hot.columnIndexMapper;

hot.rowIndexMapper.getNearestNotHiddenIndex(0, 1, true);
mapper.getNearestNotHiddenIndex(4, -1);
export const next = row => hot.rowIndexMapper.getNearestNotHiddenIndex(row, 1, true);
export const one = (row, start) => hot.rowIndexMapper.getNearestNotHiddenIndex(row, 1, false);
export const back = row => hot.rowIndexMapper.getNearestNotHiddenIndex(row, -1, true);
