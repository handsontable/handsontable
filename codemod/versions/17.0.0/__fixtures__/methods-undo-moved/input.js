import Handsontable from 'handsontable';

const hot = new Handsontable(document.getElementById('grid'), { data: [[1, 2]], undo: true });

document.getElementById('undo').addEventListener('click', () => {
  if (hot.isUndoAvailable()) {
    hot.undo();
  }
});

document.getElementById('redo').addEventListener('click', () => {
  if (hot.isRedoAvailable()) {
    hot.redo();
  }
});

document.getElementById('reset').addEventListener('click', () => {
  hot.clearUndo();
  hot.undoRedo.clear();
});

const history = hot.undoRedo;
