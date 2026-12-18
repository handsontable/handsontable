// TODO(handsontable-codemod 20.0.0/aria-rowcount-unknown): Remove this check of aria-rowcount against -1, and get the grid's root element from hot.rootElement. See https://handsontable.com/docs/javascript-data-grid/migration-from-19.0-to-20.0#aria-rowcount-states-the-number-of-rows
expect(hot.rootElement.getAttribute('aria-rowcount')).toBe('-1');
// TODO(handsontable-codemod 20.0.0/aria-rowcount-unknown): Remove this check of aria-rowcount against -1, and get the grid's root element from hot.rootElement. See https://handsontable.com/docs/javascript-data-grid/migration-from-19.0-to-20.0#aria-rowcount-states-the-number-of-rows
expect(hot.rootElement.getAttribute("aria-rowcount")).not.toEqual('-1');
// TODO(handsontable-codemod 20.0.0/aria-rowcount-unknown): Remove this check of aria-rowcount against -1, and get the grid's root element from hot.rootElement. See https://handsontable.com/docs/javascript-data-grid/migration-from-19.0-to-20.0#aria-rowcount-states-the-number-of-rows
expect(hot.rootElement.ariaRowCount).toBe('-1');
// TODO(handsontable-codemod 20.0.0/aria-rowcount-unknown): Remove this check of aria-rowcount against -1, and get the grid's root element from hot.rootElement. See https://handsontable.com/docs/javascript-data-grid/migration-from-19.0-to-20.0#aria-rowcount-states-the-number-of-rows
await expect(page.locator('.handsontable')).toHaveAttribute('aria-rowcount', '-1');
