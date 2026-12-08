import Handsontable from 'handsontable';

const hot = new Handsontable(document.getElementById('grid'), {
  data: [[1, 2]],
  persistentState: true,
  manualColumnResize: true,
  persistentStateReset(key) {
    console.log(key);
  },
});

hot.addHook('persistentStateSave', (key, value) => {
  console.log(key, value);
});

Handsontable.hooks.add('persistentStateLoad', (key, holder) => {
  console.log(key, holder.value);
});

hot.getPlugin('persistentState').resetValue('columnWidths');
