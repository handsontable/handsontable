import { HotTable, HotColumn } from '@handsontable/react-wrapper';

export const Grid = () => (
  <HotTable data={[[1]]} language="sr-Latn-RS">
    {/* TODO(handsontable-codemod 19.0.0/sr-sp-language-code): Replace the sr-SP language code with sr-Latn-RS. See https://handsontable.com/docs/javascript-data-grid/migration-from-18.1-to-19.0#the-sr-sp-language-code-is-deprecated */}
    <HotColumn language="sr-SP" />
  </HotTable>
);
