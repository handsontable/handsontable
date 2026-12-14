import Handsontable from 'handsontable';

const hot = new Handsontable(document.body, { data: [[1]] });

hot.updateSettings({
  // Reset the widths.
  colWidths: null,
});
