import Handsontable from 'handsontable';

const hot = new Handsontable(document.getElementById('grid'), { data: [[1, 2]], undo: true });

document.getElementById('undo').addEventListener('click', () => {
  if (hot.getPlugin('undoRedo').isUndoAvailable()) {
    hot.getPlugin('undoRedo').undo();
  }
});

document.getElementById('reset').addEventListener('click', () => {
  hot.getPlugin('undoRedo').clear();
});

// TODO(handsontable-codemod 17.0.0/core-undo-methods): Call them on the plugin: hot.getPlugin('undoRedo').
const history = hot.undoRedo;
