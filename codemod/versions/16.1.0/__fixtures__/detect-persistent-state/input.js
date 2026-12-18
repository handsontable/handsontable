import Handsontable from 'handsontable';

const hot = new Handsontable(document.getElementById('grid'), {
  persistentState: true,
});

hot.addHook('persistentStateSave', (key, value) => {
  console.log(key, value);
});
