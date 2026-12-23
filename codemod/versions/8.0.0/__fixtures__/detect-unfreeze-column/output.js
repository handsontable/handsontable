import Handsontable from 'handsontable';

const hot = new Handsontable(el, { data, manualColumnFreeze: true });

// TODO(handsontable-codemod 8.0.0/unfreeze-column): Check where the column must go after this call. See https://handsontable.com/docs/javascript-data-grid/migration-from-7.4-to-8.0#changes-to-the-manualcolumnfreeze-plugin
hot.getPlugin('manualColumnFreeze').unfreezeColumn(0);
