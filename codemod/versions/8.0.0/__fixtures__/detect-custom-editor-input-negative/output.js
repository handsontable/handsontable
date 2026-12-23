import Handsontable from 'handsontable';

export class UpperEditor extends Handsontable.editors.TextEditor {
  getValue() {
    return super.getValue().toUpperCase();
  }
}

export const input = () => document.querySelector('.handsontableInput');
