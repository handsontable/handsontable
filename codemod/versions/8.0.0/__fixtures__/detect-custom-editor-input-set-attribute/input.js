import Handsontable from 'handsontable';

export class PasswordEditor extends Handsontable.editors.TextEditor {
  createElements() {
    super.createElements();
    this.TEXTAREA = document.createElement('input');
    this.TEXTAREA.setAttribute('class', 'handsontableInput');
  }
}
