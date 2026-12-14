// A test helper that never names the grid package.
// TODO(handsontable-codemod 20.0.0/multi-select-editor-shared-controls): Update this selector for the new markup of the multi-select editor. See https://handsontable.com/docs/javascript-data-grid/migration-from-19.0-to-20.0#the-multi-select-editors-search-field-and-options-are-shared-controls
export const OPTION = '.ht-multi-select-editor li > div > input';
// TODO(handsontable-codemod 20.0.0/multi-select-editor-shared-controls): Update this selector for the new markup of the multi-select editor. See https://handsontable.com/docs/javascript-data-grid/migration-from-19.0-to-20.0#the-multi-select-editors-search-field-and-options-are-shared-controls
export const OPTION_TEXT = '.ht-multi-select-editor li label';
// TODO(handsontable-codemod 20.0.0/multi-select-editor-shared-controls): Update this selector for the new markup of the multi-select editor. See https://handsontable.com/docs/javascript-data-grid/migration-from-19.0-to-20.0#the-multi-select-editors-search-field-and-options-are-shared-controls
export const SEARCH = '[aria-label="Search options"].ht-multi-select-editor-search-input';
// TODO(handsontable-codemod 20.0.0/multi-select-editor-shared-controls): Update this selector for the new markup of the multi-select editor. See https://handsontable.com/docs/javascript-data-grid/migration-from-19.0-to-20.0#the-multi-select-editors-search-field-and-options-are-shared-controls
export const SEARCH_CHILD = '.ht-multi-select-editor-search-input-wrapper > input';
// TODO(handsontable-codemod 20.0.0/multi-select-editor-shared-controls): Update this selector for the new markup of the multi-select editor. See https://handsontable.com/docs/javascript-data-grid/migration-from-19.0-to-20.0#the-multi-select-editors-search-field-and-options-are-shared-controls
export const SEARCH_TEXT = '.ht-multi-select-editor-search-input[type="text"]';

// The new markup of an option, and unrelated lists.
export const OPTION_OK = '.ht-multi-select-editor li .ht-checkbox__input';
export const OPTION_TEXT_OK = '.ht-multi-select-editor li .ht-checkbox__label';
export const UNRELATED = '.my-list li div input';
export const SEARCH_OK = '.ht-multi-select-editor-search-input-wrapper .ht-multi-select-editor-search-input';
export const SEARCH_TYPE_OK = '.ht-multi-select-editor-search-input[type="search"]';
export const TWO_QUERIES = ['.ht-multi-select-editor', 'li label'];
