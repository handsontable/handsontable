import Handsontable from 'handsontable';
import { editors } from 'handsontable';

class MyEditor extends Handsontable.editors.BaseEditor {
  open() {
    this.input.focus();
  }
}

export class OtherEditor extends editors.BaseEditor {}

// An editor that extends TextEditor, or that comes from editorFactory(), already uses the editor shortcut context.
class Upper extends Handsontable.editors.TextEditor {}

export const RatingEditor = Handsontable.editors.editorFactory({
  init(editor) {},
});
