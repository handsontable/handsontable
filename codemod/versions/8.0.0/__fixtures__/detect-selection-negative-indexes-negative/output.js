import Handsontable from 'handsontable';

const hot = new Handsontable(el, { data, afterDeselect: () => hide() });

const list = { getSelected: () => [] };

export const chosen = list.getSelected();
hot.selectCell(0, 0);
