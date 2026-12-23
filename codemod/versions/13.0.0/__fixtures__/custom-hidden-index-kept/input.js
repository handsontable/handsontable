import Handsontable from 'handsontable';

const hot = new Handsontable(document.body, {});

export function find(row, step, start, mapper) {
  hot.rowIndexMapper.getFirstNotHiddenIndex(row, 1, true, start);
  hot.rowIndexMapper.getFirstNotHiddenIndex(row, step);
  hot.rowIndexMapper.getFirstNotHiddenIndex(0, 1, true, next());
  hot.rowIndexMapper.getFirstNotHiddenIndex(5, -1, true, 4);
  mapper.getFirstNotHiddenIndex(row, 1);
}
