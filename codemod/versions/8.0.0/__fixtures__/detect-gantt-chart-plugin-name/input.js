import Handsontable from 'handsontable';

const hot = new Handsontable(el, { data });

hot.getPlugin('GanttChart').setYear(2019);
