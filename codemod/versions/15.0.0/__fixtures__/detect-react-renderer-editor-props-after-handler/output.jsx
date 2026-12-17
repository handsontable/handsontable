import { HotTable, HotColumn } from '@handsontable/react';

// TODO(handsontable-codemod 15.0.0/react-renderer-editor-props): Rename this prop when you move to @handsontable/react-wrapper: renderer becomes hotRenderer, and... See https://handsontable.com/docs/javascript-data-grid/migration-from-14.6-to-15.0#introducing-the-new-react-wrapper
export const Grid = ({ save, score }) => (
  <HotTable
    afterChange={(changes) => {
      if (changes) {
        changes.forEach((change) => { save({ change }); });
      }
    }}
    renderer={score}
    editor={false}
  >
    {/* TODO(handsontable-codemod 15.0.0/react-renderer-editor-props): Rename this prop when you move to @handsontable/react-wrapper: renderer becomes hotRenderer, and... See https://handsontable.com/docs/javascript-data-grid/migration-from-14.6-to-15.0#introducing-the-new-react-wrapper */}
    <HotColumn data="score" renderer = {score} />
  </HotTable>
);
