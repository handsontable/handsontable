import Handsontable from 'handsontable';

const hot = new Handsontable(document.body, {});
const mapper = hot.rowIndexMapper;

mapper.getFirstNotHiddenIndex(0, 1, false);
mapper.getFirstNotHiddenIndex(0, 1, 1);
mapper.getFirstNotHiddenIndex(0, 1, both, 1);
