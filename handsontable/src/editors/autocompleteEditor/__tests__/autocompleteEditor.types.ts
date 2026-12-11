import Handsontable from 'handsontable';
import type { HotInstance } from 'handsontable';
import { AutocompleteEditor } from 'handsontable/editors';

const element = document.createElement('div');
const hot = Handsontable(element, {}) as unknown as HotInstance;
const editor = new AutocompleteEditor(hot);

// abstract ones
editor.open();
editor.close();
editor.beginEditing();
editor.createElements();
editor.finishEditing();
editor.updateChoicesList([1, 2, 3]);
editor.updateChoicesList(['test', 'test2', 'test3']);
editor.updateChoicesList(['test', 2, 'test3']);
editor.updateChoicesList([{ key: 'test', value: 'test' }, { key: 'test2', value: 'test2' }]);
editor.updateChoicesList([{ key: 1, value: 'test' }, { key: 'test2', value: 2 }]);

const value: unknown = editor.getValue();

// editor specific ones
editor.queryChoices('test');

const dropdownHeight: number = editor.getDropdownHeight();
const dropdownWidth: number = editor.getDropdownWidth();
const targetDropdownWidth: number = editor.getTargetDropdownWidth();
const targetDropdownHeight: number = editor.getTargetDropdownHeight();

// The editor edits in a text field with a list of its own, not in a nested grid: it has none of the
// members of the nested-grid editor.
// @ts-expect-error The editor has no nested grid.
editor.htEditor;
// @ts-expect-error The editor has no nested grid container.
editor.htContainer;
// @ts-expect-error The editor has no nested grid options.
editor.htOptions;
