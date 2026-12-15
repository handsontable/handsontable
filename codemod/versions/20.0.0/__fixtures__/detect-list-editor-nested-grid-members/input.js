import Handsontable from 'handsontable';

class CustomAutocompleteEditor extends Handsontable.editors.AutocompleteEditor {
  getHighlightedChoice() {
    const selected = this.htEditor.getSelectedLast();

    return selected ? this.htEditor.getDataAtCell(selected[0], 0) : null;
  }

  open() {
    super.open();
    this.htContainer.style.minWidth = '200px';
  }
}

class CustomDropdownEditor extends Handsontable.editors.DropdownEditor {
  prepare(...args) {
    super.prepare(...args);

    const { htOptions } = this;
    const grid = this['htEditor'];
  }
}
