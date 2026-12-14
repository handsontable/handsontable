import Handsontable from 'handsontable';
import { editors } from 'handsontable';

// TODO(handsontable-codemod 20.0.0/editor-shortcut-context): Check the keyboard handling of this custom editor. See https://handsontable.com/docs/javascript-data-grid/migration-from-19.0-to-20.0#a-custom-editor-built-on-baseeditor-gets-the-editors-keyboard-shortcuts
class MyEditor extends Handsontable.editors.BaseEditor {
  open() {
    this.input.focus();
  }
}

// TODO(handsontable-codemod 20.0.0/editor-shortcut-context): Check the keyboard handling of this custom editor. See https://handsontable.com/docs/javascript-data-grid/migration-from-19.0-to-20.0#a-custom-editor-built-on-baseeditor-gets-the-editors-keyboard-shortcuts
export class OtherEditor extends editors.BaseEditor {}

// An editor that extends TextEditor, or that comes from editorFactory(), already uses the editor shortcut context.
class Upper extends Handsontable.editors.TextEditor {}

export const RatingEditor = Handsontable.editors.editorFactory({
  init(editor) {},
});
