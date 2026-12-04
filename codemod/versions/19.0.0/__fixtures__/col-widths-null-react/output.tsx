import { HotTable } from '@handsontable/react-wrapper';

export const Grid = () => (
  <>
    <HotTable data={[[1]]} colWidths={50} />
    <HotTable settings={{ data: [[1]], colWidths: 50 }} />
    <HotTable data={[[1]]} colWidths={120} />
  </>
);
