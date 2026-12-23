import Handsontable from 'handsontable';

const hot = new Handsontable(el, { data });

hot.getSourceData()?.push(['new']);
