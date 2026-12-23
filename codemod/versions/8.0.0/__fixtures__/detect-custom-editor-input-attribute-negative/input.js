import Handsontable from 'handsontable';

export class PasswordEditor extends Handsontable.editors.TextEditor {
  createElements() {
    super.createElements();
    this.TEXTAREA = document.createElement('input');
    this.TEXTAREA.className = 'handsontableInput';
    this.TEXTAREA.setAttribute('data-hot-input', '');
  }
}
