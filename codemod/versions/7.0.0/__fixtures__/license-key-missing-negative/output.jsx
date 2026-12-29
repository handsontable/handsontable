import Handsontable from 'handsontable';
import { HotTable } from '@handsontable/react';

const hot = new Handsontable(container, { data, licenseKey: key });

export const Grid = () => <HotTable data={data} licenseKey={key} />;
