// A grid in 19.0 had aria-rowcount="-1" on its root element.
const root = hot.rootElement;
const withCount = document.querySelector('[aria-rowcount]');
const large = document.querySelector('[aria-rowcount="-10"]');
const columns = document.querySelector('[aria-colcount="-1"]');
const index = document.querySelector('[aria-rowindex="-1"]');
const rows = Number(hot.rootElement.getAttribute('aria-rowcount'));
const hasRows = hot.rootElement.getAttribute('aria-rowcount') !== '0';

expect(hot.rootElement.getAttribute('aria-rowcount')).toBe('101');
expect(hot.rootElement.getAttribute('aria-colcount')).toBe('-1');
await expect(page.locator('.handsontable')).toHaveAttribute('aria-rowcount', '101');
