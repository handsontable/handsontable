import { HotTable } from '@handsontable/react-wrapper';

export const Grid = () => (
  <>
    <HotTable data={[[1]]} colWidths={null} />
    <HotTable settings={{ data: [[1]], colWidths: null }} />
    <HotTable data={[[1]]} colWidths={120} />
  </>
);
