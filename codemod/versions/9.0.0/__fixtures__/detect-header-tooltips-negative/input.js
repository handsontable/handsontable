import Handsontable from 'handsontable';

// headerTooltips is gone.
new Handsontable(el, { data, afterGetColHeader: addTooltip, colHeaders: true });
