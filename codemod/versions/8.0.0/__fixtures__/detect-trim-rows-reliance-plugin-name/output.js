import Handsontable from 'handsontable';

const hot = new Handsontable(el, { data, nestedRows: true });

// TODO(handsontable-codemod 8.0.0/trim-rows-reliance): Check whether this grid sets trimRows: true. See https://handsontable.com/docs/javascript-data-grid/migration-from-7.4-to-8.0#plugins-no-longer-enable-other-plugins
hot.getPlugin('TrimRows').trimRow(2);
