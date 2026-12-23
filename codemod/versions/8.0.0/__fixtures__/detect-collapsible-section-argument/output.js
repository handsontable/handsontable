import Handsontable from 'handsontable';

const hot = new Handsontable(el, { data, collapsibleColumns: true });
const plugin = hot.getPlugin('collapsibleColumns');
const section = { row: -3, col: 4 };

// TODO(handsontable-codemod 8.0.0/collapsible-section-argument): Pass an array of coordinates to toggleCollapsibleSection().
plugin.toggleCollapsibleSection({ row: -2, col: 1 }, 'collapse');
// TODO(handsontable-codemod 8.0.0/collapsible-section-argument): Pass an array of coordinates to toggleCollapsibleSection().
plugin.toggleCollapsibleSection(section, 'expand');
