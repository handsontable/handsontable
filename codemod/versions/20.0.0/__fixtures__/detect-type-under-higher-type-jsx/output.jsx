import { HotTable, HotColumn } from '@handsontable/react-wrapper';

export function Positions({ rows }) {
  return (
    <HotTable data={rows} type="numeric">
      {/* TODO(handsontable-codemod 20.0.0/type-under-higher-type): Check that this type does not need an option of the type set above it. See https://handsontable.com/docs/javascript-data-grid/migration-from-19.0-to-20.0#a-column-or-cell-type-drops-the-options-of-a-higher-level-type */}
      <HotColumn data="symbol" type="text" />
      <HotColumn data="quantity" />
    </HotTable>
  );
}
