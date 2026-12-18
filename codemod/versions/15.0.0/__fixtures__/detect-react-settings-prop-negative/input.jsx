import { HotTable } from '@handsontable/react';
import { Panel } from './Panel';

const settings = { colHeaders: true };

export const Spread = () => <HotTable {...settings} />;
export const Other = () => <Panel settings={settings} />;
export const read = hot => hot.getSettings();
