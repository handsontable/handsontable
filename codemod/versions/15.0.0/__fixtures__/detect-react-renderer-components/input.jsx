import { HotTable, HotColumn } from '@handsontable/react';
import { ScoreRenderer } from './ScoreRenderer';

export const Grid = () => (
  <HotTable data={[]}>
    <HotColumn data="score">
      <ScoreRenderer hot-renderer />
    </HotColumn>
    <HotColumn data="rate">
      <ScoreRenderer
        hot-renderer={true}
      />
    </HotColumn>
  </HotTable>
);
