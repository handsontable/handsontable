import Handsontable from 'handsontable';

const hot = new Handsontable(el, {
  data,
  // TODO(handsontable-codemod 9.0.0/header-tooltips): Remove headerTooltips, because 9.0 removed the plugin. See https://handsontable.com/docs/javascript-data-grid/migration-from-8.4-to-9.0#header-tooltips
  headerTooltips: { rows: true },
});

// TODO(handsontable-codemod 9.0.0/header-tooltips): Remove headerTooltips, because 9.0 removed the plugin. See https://handsontable.com/docs/javascript-data-grid/migration-from-8.4-to-9.0#header-tooltips
hot.getPlugin('headerTooltips').disablePlugin();
