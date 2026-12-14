import Handsontable from 'handsontable';

// A list editor that reads the new markup, and names that only look like the removed members.
class CustomAutocompleteEditor extends Handsontable.editors.AutocompleteEditor {
  getHighlightedChoice() {
    const current = this.TEXTAREA_PARENT.querySelector('.ht-listbox__option[data-ht-active]');

    return current ? (current.querySelector(':scope > .ht-listbox__label') ?? current).textContent : null;
  }

  open() {
    super.open();
    // this.htEditor was removed in 20.0.
    this.htEditorElement = this.TEXTAREA_PARENT;
    this.myhtContainer = document.createElement('div');
    this.options = { htOptionsCount: 0 };
  }
}
