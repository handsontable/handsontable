import { HotTable, HotColumn } from '@handsontable/react';
import { ScoreRenderer, ScoreEditor } from './score';

export const Grid = () => (
  <HotTable data={[]}>
    <HotColumn data="score" hotRenderer={null}>
      <ScoreEditor hot-editor />
      <ScoreRenderer hot-renderer-name="score" />
    </HotColumn>
  </HotTable>
);
