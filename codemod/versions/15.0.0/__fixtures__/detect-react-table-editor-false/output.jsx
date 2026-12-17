import { HotTable, HotColumn } from '@handsontable/react';

// TODO(handsontable-codemod 15.0.0/react-table-editor-false): Keep editor={false} as it is, and set it on each <HotColumn> too if you stay below 19.0. See https://handsontable.com/docs/javascript-data-grid/migration-from-14.6-to-15.0#introducing-the-new-react-wrapper
export const ReadOnlyGrid = ({ data }) => (
  <HotTable data={data} editor={false} />
);

// TODO(handsontable-codemod 15.0.0/react-table-editor-false): Keep editor={false} as it is, and set it on each <HotColumn> too if you stay below 19.0. See https://handsontable.com/docs/javascript-data-grid/migration-from-14.6-to-15.0#introducing-the-new-react-wrapper
export const Grid = ({ save }) => (
  <HotTable
    data={[]}
    afterChange={(changes) => { save({ changes }); }}
    editor={ false }
  >
    <HotColumn data="score" />
  </HotTable>
);
