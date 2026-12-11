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
