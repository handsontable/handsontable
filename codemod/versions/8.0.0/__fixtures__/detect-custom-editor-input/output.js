import Handsontable from 'handsontable';

export class PasswordEditor extends Handsontable.editors.TextEditor {
  createElements() {
    super.createElements();
    this.TEXTAREA = document.createElement('input');
    // TODO(handsontable-codemod 8.0.0/custom-editor-input): Add the data-hot-input attribute to the input of this editor. See https://handsontable.com/docs/javascript-data-grid/migration-from-7.4-to-8.0#custom-editors
    this.TEXTAREA.className = 'handsontableInput';
  }
}

export class CodeEditor extends Handsontable.editors.BaseEditor {
  init() {
    this.input = document.createElement('input');
    // TODO(handsontable-codemod 8.0.0/custom-editor-input): Add the data-hot-input attribute to the input of this editor. See https://handsontable.com/docs/javascript-data-grid/migration-from-7.4-to-8.0#custom-editors
    this.input.classList.add('code', 'handsontableInput');
    this.extra = document.createElement('input');
    // TODO(handsontable-codemod 8.0.0/custom-editor-input): Add the data-hot-input attribute to the input of this editor. See https://handsontable.com/docs/javascript-data-grid/migration-from-7.4-to-8.0#custom-editors
    Handsontable.dom.addClass(this.extra, 'handsontableInput');
  }
}
