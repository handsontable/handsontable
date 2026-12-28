import Handsontable from 'handsontable';

// observeChanges and 'afterChangesObserved' are gone.
new Handsontable(el, { data, afterChange: () => save() });
observeChangesOf(data);
