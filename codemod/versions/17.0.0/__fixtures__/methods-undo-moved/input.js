import Handsontable from 'handsontable';

const hot = new Handsontable(document.getElementById('grid'), { data: [[1, 2]], undo: true });

document.getElementById('undo').addEventListener('click', () => {
  if (hot.isUndoAvailable()) {
    hot.undo();
  }
});

document.getElementById('reset').addEventListener('click', () => {
  hot.clearUndo();
});

const history = hot.undoRedo;
