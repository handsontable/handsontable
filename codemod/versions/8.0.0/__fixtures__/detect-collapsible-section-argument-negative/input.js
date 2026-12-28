import Handsontable from 'handsontable';

const hot = new Handsontable(el, { data, collapsibleColumns: true });
const plugin = hot.getPlugin('collapsibleColumns');
const sections = [{ row: -3, col: 4 }];

plugin.toggleCollapsibleSection([{ row: -2, col: 1 }], 'collapse');
plugin.toggleCollapsibleSection(sections, 'expand');
