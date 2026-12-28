import Handsontable from 'handsontable';

import { ganttChartOf } from './charts';

const hot = new Handsontable(el, { data });

ganttChartOf(hot.getPlugin('filters'));
