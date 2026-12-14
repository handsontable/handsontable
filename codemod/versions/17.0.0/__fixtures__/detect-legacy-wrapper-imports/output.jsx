// TODO(handsontable-codemod 17.0.0/legacy-wrapper-imports): Replace this import with the current wrapper package.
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
