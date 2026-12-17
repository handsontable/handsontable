import Handsontable from 'handsontable';

new Handsontable(document.querySelector('#grid'), {
  filters: true,
  // TODO(handsontable-codemod 20.0.0/filters-panel-menu-keys): Replace the Filters keys of the column menu with the 'filters' key. See https://handsontable.com/docs/javascript-data-grid/migration-from-19.0-to-20.0#the-filter-panel-is-a-section-of-the-column-menu
  dropdownMenu: ['col_left', 'filter_by_condition', 'filter_action_bar'],
});

// TODO(handsontable-codemod 20.0.0/filters-panel-menu-keys): Replace the Filters keys of the column menu with the 'filters' key. See https://handsontable.com/docs/javascript-data-grid/migration-from-19.0-to-20.0#the-filter-panel-is-a-section-of-the-column-menu
const value = document.querySelector('td.htFiltersMenuValue');

// The new key, the parts of the panel by their class, and the names of the conditions still work.
const panel = document.querySelector('.htFiltersMenuSection .htFiltersMenuValue');
const settings = { dropdownMenu: ['filters'], filters: { panel: ['byValue', 'buttons'] } };
const condition = ['by_value', 'not_between'];

const okButton = document.querySelector('.htUIButtonOK');
const input = document.createElement('input');
