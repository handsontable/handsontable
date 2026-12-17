import { HotTable, HotColumn, BaseEditorComponent } from '@handsontable/react';

class ScoreEditor extends BaseEditorComponent {
  open() {}
}

// The namespace form of the same class.
import * as Wrapper from '@handsontable/react';
export class RateEditor extends Wrapper.BaseEditorComponent {
  open() {}
}

export const Grid = () => (
  <HotTable data={[]}>
    <HotColumn data="score">
      {/* An editor component. */}
      <ScoreEditor hot-editor />
    </HotColumn>
  </HotTable>
);
