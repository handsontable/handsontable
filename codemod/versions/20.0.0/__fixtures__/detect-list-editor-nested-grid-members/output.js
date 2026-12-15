import Handsontable from 'handsontable';

class CustomAutocompleteEditor extends Handsontable.editors.AutocompleteEditor {
  getHighlightedChoice() {
    // TODO(handsontable-codemod 20.0.0/list-editor-nested-grid-members): Replace this read of htEditor, htContainer, or htOptions if it is on an AutocompleteEditor or a... See https://handsontable.com/docs/javascript-data-grid/migration-from-19.0-to-20.0#the-autocomplete-and-dropdown-lists-are-a-listbox
    const selected = this.htEditor.getSelectedLast();

    // TODO(handsontable-codemod 20.0.0/list-editor-nested-grid-members): Replace this read of htEditor, htContainer, or htOptions if it is on an AutocompleteEditor or a... See https://handsontable.com/docs/javascript-data-grid/migration-from-19.0-to-20.0#the-autocomplete-and-dropdown-lists-are-a-listbox
    return selected ? this.htEditor.getDataAtCell(selected[0], 0) : null;
  }

  open() {
    super.open();
    // TODO(handsontable-codemod 20.0.0/list-editor-nested-grid-members): Replace this read of htEditor, htContainer, or htOptions if it is on an AutocompleteEditor or a... See https://handsontable.com/docs/javascript-data-grid/migration-from-19.0-to-20.0#the-autocomplete-and-dropdown-lists-are-a-listbox
    this.htContainer.style.minWidth = '200px';
  }
}

class CustomDropdownEditor extends Handsontable.editors.DropdownEditor {
  prepare(...args) {
    super.prepare(...args);

    // TODO(handsontable-codemod 20.0.0/list-editor-nested-grid-members): Replace this read of htEditor, htContainer, or htOptions if it is on an AutocompleteEditor or a... See https://handsontable.com/docs/javascript-data-grid/migration-from-19.0-to-20.0#the-autocomplete-and-dropdown-lists-are-a-listbox
    const { htOptions } = this;
    // TODO(handsontable-codemod 20.0.0/list-editor-nested-grid-members): Replace this read of htEditor, htContainer, or htOptions if it is on an AutocompleteEditor or a... See https://handsontable.com/docs/javascript-data-grid/migration-from-19.0-to-20.0#the-autocomplete-and-dropdown-lists-are-a-listbox
    const grid = this['htEditor'];
  }
}
