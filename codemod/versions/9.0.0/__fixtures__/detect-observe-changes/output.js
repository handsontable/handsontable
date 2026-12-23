import Handsontable from 'handsontable';

const hot = new Handsontable(el, {
  data,
  // TODO(handsontable-codemod 9.0.0/observe-changes): Remove observeChanges and the afterChangesObserved hook, because 9.0 removed the plugin. See https://handsontable.com/docs/javascript-data-grid/migration-from-8.4-to-9.0#observe-changes
  observeChanges: true,
  // TODO(handsontable-codemod 9.0.0/observe-changes): Remove observeChanges and the afterChangesObserved hook, because 9.0 removed the plugin. See https://handsontable.com/docs/javascript-data-grid/migration-from-8.4-to-9.0#observe-changes
  afterChangesObserved: () => save(),
});

// TODO(handsontable-codemod 9.0.0/observe-changes): Remove observeChanges and the afterChangesObserved hook, because 9.0 removed the plugin. See https://handsontable.com/docs/javascript-data-grid/migration-from-8.4-to-9.0#observe-changes
hot.getPlugin('observeChanges').disablePlugin();
// TODO(handsontable-codemod 9.0.0/observe-changes): Remove observeChanges and the afterChangesObserved hook, because 9.0 removed the plugin. See https://handsontable.com/docs/javascript-data-grid/migration-from-8.4-to-9.0#observe-changes
hot.addHook('afterChangesObserved', save);
