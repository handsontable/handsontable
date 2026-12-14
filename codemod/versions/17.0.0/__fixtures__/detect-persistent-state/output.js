import Handsontable from 'handsontable';

const hot = new Handsontable(document.getElementById('grid'), {
  data: [[1, 2]],
  // TODO(handsontable-codemod 17.0.0/persistent-state): Replace the PersistentState plugin with your own storage.
  persistentState: true,
  manualColumnResize: true,
  // TODO(handsontable-codemod 17.0.0/persistent-state): Replace the PersistentState plugin with your own storage.
  persistentStateReset(key) {
    console.log(key);
  },
});

// TODO(handsontable-codemod 17.0.0/persistent-state): Replace the PersistentState plugin with your own storage.
hot.addHook('persistentStateSave', (key, value) => {
  console.log(key, value);
});

// TODO(handsontable-codemod 17.0.0/persistent-state): Replace the PersistentState plugin with your own storage.
Handsontable.hooks.add('persistentStateLoad', (key, holder) => {
  console.log(key, holder.value);
});

// TODO(handsontable-codemod 17.0.0/persistent-state): Replace the PersistentState plugin with your own storage.
hot.getPlugin('persistentState').resetValue('columnWidths');
