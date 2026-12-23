import Handsontable from 'handsontable';

const hot = new Handsontable(el, { data, manualColumnFreeze: true });

// TODO(handsontable-codemod 8.0.0/column-move-reliance): Check whether this grid sets manualColumnMove: true. See https://handsontable.com/docs/javascript-data-grid/migration-from-7.4-to-8.0#plugins-no-longer-enable-other-plugins
hot.getPlugin('manualColumnMove').dragColumn(2, 0);
