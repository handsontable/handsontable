import Handsontable from 'handsontable';

const hot = new Handsontable(document.getElementById('grid'), {
  // TODO(handsontable-codemod 16.1.0/persistent-state): Replace the PersistentState plugin with your own storage.
  persistentState: true,
});

// TODO(handsontable-codemod 16.1.0/persistent-state): Replace the PersistentState plugin with your own storage.
hot.addHook('persistentStateSave', (key, value) => {
  console.log(key, value);
});
