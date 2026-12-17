import Handsontable from 'handsontable';

// A file that gets the editor by name, and names neither class.
const dropdown = hot.getActiveEditor() ?? Handsontable.editors.getEditor('dropdown', hot);
// TODO(handsontable-codemod 20.0.0/list-editor-nested-grid-members): Replace this read of htEditor, htContainer, or htOptions if it is on an AutocompleteEditor or a... See https://handsontable.com/docs/javascript-data-grid/migration-from-19.0-to-20.0#the-autocomplete-and-dropdown-lists-are-a-listbox
const { htEditor } = dropdown;
// TODO(handsontable-codemod 20.0.0/list-editor-nested-grid-members): Replace this read of htEditor, htContainer, or htOptions if it is on an AutocompleteEditor or a... See https://handsontable.com/docs/javascript-data-grid/migration-from-19.0-to-20.0#the-autocomplete-and-dropdown-lists-are-a-listbox
const { htContainer, htOptions } = hot.getActiveEditor();
const autocomplete = Handsontable.editors.getEditor("autocomplete", hot);
// TODO(handsontable-codemod 20.0.0/list-editor-nested-grid-members): Replace this read of htEditor, htContainer, or htOptions if it is on an AutocompleteEditor or a... See https://handsontable.com/docs/javascript-data-grid/migration-from-19.0-to-20.0#the-autocomplete-and-dropdown-lists-are-a-listbox
const { htEditor: grid } = autocomplete;
const [first] = items;
const { htOptionsCount } = dropdown;
