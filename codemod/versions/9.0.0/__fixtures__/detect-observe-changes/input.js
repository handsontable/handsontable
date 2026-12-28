import Handsontable from 'handsontable';

const hot = new Handsontable(el, {
  data,
  observeChanges: true,
  afterChangesObserved: () => save(),
});

hot.getPlugin('observeChanges').disablePlugin();
hot.addHook('afterChangesObserved', save);
