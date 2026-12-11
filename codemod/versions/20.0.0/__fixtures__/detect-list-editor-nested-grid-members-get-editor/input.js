import Handsontable from 'handsontable';

// A file that gets the editor by name, and names neither class.
const dropdown = hot.getActiveEditor() ?? Handsontable.editors.getEditor('dropdown', hot);
const { htEditor } = dropdown;
const { htContainer, htOptions } = hot.getActiveEditor();
const autocomplete = Handsontable.editors.getEditor("autocomplete", hot);
const { htEditor: grid } = autocomplete;
const [first] = items;
const { htOptionsCount } = dropdown;
