import { HotTable, HotColumn, BaseEditorComponent } from '@handsontable/react';

// TODO(handsontable-codemod 15.0.0/react-editor-components): Change this editor to a function component with the useHotEditor hook when you move to... See https://handsontable.com/docs/javascript-data-grid/migration-from-14.6-to-15.0#custom-editor-changes
class ScoreEditor extends BaseEditorComponent {
  open() {}
}

// The namespace form of the same class.
import * as Wrapper from '@handsontable/react';
// TODO(handsontable-codemod 15.0.0/react-editor-components): Change this editor to a function component with the useHotEditor hook when you move to... See https://handsontable.com/docs/javascript-data-grid/migration-from-14.6-to-15.0#custom-editor-changes
export class RateEditor extends Wrapper.BaseEditorComponent {
  open() {}
}

export const Grid = () => (
  <HotTable data={[]}>
    <HotColumn data="score">
      {/* An editor component. */}
      {/* TODO(handsontable-codemod 15.0.0/react-editor-components): Change this editor to a function component with the useHotEditor hook when you move to... See https://handsontable.com/docs/javascript-data-grid/migration-from-14.6-to-15.0#custom-editor-changes */}
      <ScoreEditor hot-editor />
    </HotColumn>
  </HotTable>
);
