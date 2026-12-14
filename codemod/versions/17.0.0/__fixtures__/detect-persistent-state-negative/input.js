import Handsontable from 'handsontable';

const store = { persistentStateKey: 'grid', persistent: true };
const hot = new Handsontable(document.getElementById('grid'), {
  data: [[1, 2]],
  afterColumnResize(column, width) {
    localStorage.setItem(store.persistentStateKey, String(width));
  },
});

// The persistentStateSave hook went away with the plugin.
const label = 'persistentStateSaved';

hot.getPlugin('undoRedo').undo();
export { label };
