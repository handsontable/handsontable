import { HotTable, HotColumn } from '@handsontable/react';
import { ScoreRenderer } from './ScoreRenderer';

export const Grid = () => (
  <HotTable data={[]}>
    <HotColumn data="score">
      {/* TODO(handsontable-codemod 15.0.0/react-renderer-components): Pass this component in the renderer prop when you move to @handsontable/react-wrapper. See https://handsontable.com/docs/javascript-data-grid/migration-from-14.6-to-15.0#custom-renderer-changes */}
      <ScoreRenderer hot-renderer />
    </HotColumn>
    <HotColumn data="rate">
      {/* TODO(handsontable-codemod 15.0.0/react-renderer-components): Pass this component in the renderer prop when you move to @handsontable/react-wrapper. See https://handsontable.com/docs/javascript-data-grid/migration-from-14.6-to-15.0#custom-renderer-changes */}
      <ScoreRenderer
        hot-renderer={true}
      />
    </HotColumn>
  </HotTable>
);
