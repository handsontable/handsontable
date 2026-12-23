import { HotTable } from '@handsontable/react';

export const Off = () => <HotTable data={rows} formulas={false} />;
export const Other = () => <Sheet formulas />;
export const features = { formulas: true, tooltips: false };
