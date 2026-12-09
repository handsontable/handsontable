import { HotTable, HotColumn } from '@handsontable/react-wrapper';

export function Positions({ rows }) {
  return (
    <HotTable data={rows} type="numeric">
      <HotColumn data="symbol" type="text" />
      <HotColumn data="quantity" />
    </HotTable>
  );
}
