import { HotTable, HotColumn } from '@handsontable/react';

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
    <HotColumn data="score" renderer = {score} />
  </HotTable>
);
