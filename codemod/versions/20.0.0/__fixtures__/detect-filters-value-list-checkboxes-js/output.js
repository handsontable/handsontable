// TODO(handsontable-codemod 20.0.0/filters-value-list-checkboxes): Update this selector for the new markup of the Filter by value list. See https://handsontable.com/docs/javascript-data-grid/migration-from-19.0-to-20.0#the-filter-by-value-list-is-a-list-of-checkboxes
const FIRST_VALUE = '.htUIMultipleSelectHot tr:first-child input[type="checkbox"]';
// TODO(handsontable-codemod 20.0.0/filters-value-list-checkboxes): Update this selector for the new markup of the Filter by value list. See https://handsontable.com/docs/javascript-data-grid/migration-from-19.0-to-20.0#the-filter-by-value-list-is-a-list-of-checkboxes
const SELECT_ALL = '.htUISelectAll > a';
// TODO(handsontable-codemod 20.0.0/filters-value-list-checkboxes): Update this selector for the new markup of the Filter by value list. See https://handsontable.com/docs/javascript-data-grid/migration-from-19.0-to-20.0#the-filter-by-value-list-is-a-list-of-checkboxes
const CLEAR_ALL = document.querySelector('.htUIClearAll a');
// TODO(handsontable-codemod 20.0.0/filters-value-list-checkboxes): Update this selector for the new markup of the Filter by value list. See https://handsontable.com/docs/javascript-data-grid/migration-from-19.0-to-20.0#the-filter-by-value-list-is-a-list-of-checkboxes
const VALUE_LABEL = '.htUIMultipleSelect .htCheckboxRendererLabel';

// These still match the 20.0 markup.
const LIST_OK = '.htUIMultipleSelect .ht-filters-value-list__item input[type="checkbox"]';
const BUTTON_OK = '.htUISelectAll button';
