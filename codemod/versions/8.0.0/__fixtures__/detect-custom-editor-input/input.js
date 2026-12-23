import Handsontable from 'handsontable';

export class PasswordEditor extends Handsontable.editors.TextEditor {
  createElements() {
    super.createElements();
    this.TEXTAREA = document.createElement('input');
    this.TEXTAREA.className = 'handsontableInput';
  }
}

export class CodeEditor extends Handsontable.editors.BaseEditor {
  init() {
    this.input = document.createElement('input');
    this.input.classList.add('code', 'handsontableInput');
    this.extra = document.createElement('input');
    Handsontable.dom.addClass(this.extra, 'handsontableInput');
  }
}
