import Handsontable from 'handsontable';

const hot = new Handsontable(document.getElementById('grid'), { data: [[1, 2]] });
const editor = createRichTextEditor();

editor.undo();
editor.clearUndo();
hot.getPlugin('undoRedo').undo();
