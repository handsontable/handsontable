import Handsontable from 'handsontable';

const hot = new Handsontable(el, { data });

// TODO(handsontable-codemod 8.0.0/source-data-write): Write through the API instead. See https://handsontable.com/docs/javascript-data-grid/migration-from-7.4-to-8.0#data-reference-and-the-observechanges-plugin
hot.getSourceData()?.push(['new']);
