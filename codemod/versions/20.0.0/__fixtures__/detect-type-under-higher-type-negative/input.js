import Handsontable from 'handsontable';

const container = document.querySelector('#positions');

// Column types with no type above them.
new Handsontable(container, {
  columns: [
    { data: 'symbol', type: 'text' },
    { data: 'quantity', type: 'numeric' },
  ],
});

// A grid type with no type below it.
new Handsontable(container, {
  type: 'numeric',
  columns: [{ data: 'quantity' }],
});

// Objects that are not grid options.
const field = { type: 'text', name: 'symbol' };
const event = { type: 'click' };

// A renderer of the typed grid that sets the type of its own input.
export function checkboxRenderer(instance, td) {
  const input = document.createElement('input');

  input.type = 'checkbox';
  td.replaceChildren(input);
}

// A column preset that only looks like grid options, next to columns held in a variable.
export const dateColumn = Object.assign({ type: 'date', dateFormat: 'YYYY-MM-DD', correctFormat: true }, overrides);
const heldColumns = [{ data: 'symbol', type: 'text' }];

export { field, event, heldColumns };
