import Handsontable from 'handsontable';

const hot = new Handsontable(el, { data });

// TODO(handsontable-codemod 8.0.0/set-data-at-row-prop): Check whether this call adds a property that the row object does not have. See https://handsontable.com/docs/javascript-data-grid/migration-from-7.4-to-8.0#data-reference-and-the-observechanges-plugin
hot.setDataAtRowProp(0, 'available', true);
