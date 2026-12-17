import { HotTable, HotColumn } from '@handsontable/react';

export const ReadOnlyGrid = ({ data }) => (
  <HotTable data={data} editor={false} />
);

export const Grid = ({ save }) => (
  <HotTable
    data={[]}
    afterChange={(changes) => { save({ changes }); }}
    editor={ false }
  >
    <HotColumn data="score" />
  </HotTable>
);
