import Handsontable from 'handsontable';

// The handsontable editor keeps its nested grid, and this file names neither list editor.
class CustomHandsontableEditor extends Handsontable.editors.HandsontableEditor {
  open() {
    super.open();
    this.htEditor.updateSettings({ colWidths: 120 });
    this.htContainer.style.minWidth = '200px';
    this.htOptions = { ...this.htOptions };
  }
}

// A file that gets the handsontable editor by name, or an editor of another type, has no list editor.
const nested = Handsontable.editors.getEditor('handsontable', hot);
const { htEditor, htContainer } = nested;
const { htOptions } = Handsontable.editors.getEditor('text', hot);
