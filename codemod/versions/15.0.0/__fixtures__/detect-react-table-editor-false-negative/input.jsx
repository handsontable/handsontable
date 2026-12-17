import { HotTable, HotColumn } from '@handsontable/react';

// <HotTable editor={false} />
export const Grid = ({ StarsEditor }) => (
  <HotTable data={[]} editor={StarsEditor} readOnly={false}>
    <HotColumn data="score" editor={false} />
    <Cell editor={false} />
  </HotTable>
);
