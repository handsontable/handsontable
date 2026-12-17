import Handsontable from 'handsontable';
import { AutocompleteEditor } from 'handsontable/editors/autocompleteEditor';
import { autocompleteEditor } from './editors/autocompleteEditor';

// A property of the editors object and a module path are no class selector.
const registered = Handsontable.editors.autocompleteEditor;
const key = 'editors.autocompleteEditor';
const path = 'handsontable/editors/autocompleteEditor/autocompleteEditor.js';

// The new markup, and a listbox that is not the old list.
const items = document.querySelectorAll('.ht-editor__list[data-ht-open] .ht-listbox__option');
const current = document.querySelector('.ht-listbox__option[data-ht-active]');
const own = document.querySelector('.listbox');
const role = document.querySelector('[role="listbox"]');

new Handsontable(document.querySelector('#grid'), { columns: [{ type: 'autocomplete', source: ['EUR', 'USD'] }] });

// A class that only contains the name, a call on another class, and a comment.
const extra = element.classList.contains('autocompleteEditorExtra');
const mine = element.classList.contains('my-autocompleteEditor');
const other = element.classList.contains('ht-editor__list');
const byClass = document.getElementsByClassName('ht-listbox my-autocompleteEditor');
const ownList = document.getElementsByClassName('listbox');
// element.classList.contains('autocompleteEditor');
const byName = Handsontable.editors.getEditor('autocomplete', hot);
