import { HotTable, HotColumn } from '@handsontable/react';
import { registerAllModules } from 'handsontable/registry';

registerAllModules();

export function Grid({ data }) {
  return (
    <HotTable data={data}>
      <HotColumn data="name" />
    </HotTable>
  );
}
