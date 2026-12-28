import Handsontable from 'handsontable';
import { HotTable } from '@handsontable/react';

const hot = new Handsontable(container, { data });

export const Grid = () => <HotTable data={data} />;
