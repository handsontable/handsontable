import { HotTable } from '@handsontable/react';

export const Short = () => <HotTable data={rows} formulas />;
export const Long = () => <HotTable data={rows} formulas={true} />;
