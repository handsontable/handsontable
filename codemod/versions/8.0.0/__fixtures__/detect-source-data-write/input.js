import Handsontable from 'handsontable';

const hot = new Handsontable(el, { data });

hot.getSourceData()[0][0] = 'A1';
hot.getSourceDataAtRow(hot.toPhysicalRow(row)).total += 1;
hot.getSourceData().push(['new']);
hot.getSourceDataAtRow(2).splice(0, 1);
