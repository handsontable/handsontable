import { HotTable, HotColumn } from '@handsontable/react';

export const Grid = ({ scoreRenderer, StarsEditor }) => (
  <HotTable data={[]} afterChange={changes => changes.length > 0}
    renderer="html">
    <HotColumn data="score" renderer={scoreRenderer} />
    <HotColumn data="rate" editor={false} />
    <HotColumn
      data="stars"
      editor={StarsEditor}
    />
  </HotTable>
);
