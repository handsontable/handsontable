const root = document.querySelector('[aria-rowcount="-1"]');
const grids = document.querySelectorAll(".handsontable[aria-rowcount='-1']");
const unknown = hot.rootElement.getAttribute('aria-rowcount') === '-1';

if (hot.rootElement.ariaRowCount !== '-1') {
  ready();
}
