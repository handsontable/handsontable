import { HotTable, HotColumn } from '@handsontable/react-wrapper';
import { Score, Stars, BaseEditorComponent } from './cells';

export class Old extends BaseEditorComponent {}

export const Grid = () => (
  <HotTable>
    <HotColumn data="score"><Score hot-renderer /></HotColumn>
    <HotColumn data="stars"><Stars hot-editor /></HotColumn>
  </HotTable>
);
