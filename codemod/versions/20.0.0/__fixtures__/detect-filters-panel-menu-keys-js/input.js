import Handsontable from 'handsontable';

new Handsontable(document.querySelector('#grid'), {
  filters: true,
  dropdownMenu: ['col_left', 'filter_by_condition', 'filter_action_bar'],
});

const value = document.querySelector('td.htFiltersMenuValue');

// The new key, the parts of the panel by their class, and the names of the conditions still work.
const panel = document.querySelector('.htFiltersMenuSection .htFiltersMenuValue');
const settings = { dropdownMenu: ['filters'], filters: { panel: ['byValue', 'buttons'] } };
const condition = ['by_value', 'not_between'];

const okButton = document.querySelector('.htUIButtonOK');
const input = document.createElement('input');
