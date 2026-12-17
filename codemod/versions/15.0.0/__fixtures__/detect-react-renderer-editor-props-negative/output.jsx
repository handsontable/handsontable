import { HotTable, HotColumn } from '@handsontable/react';
import { Chart } from './Chart';

const columns = [{ data: 'score', renderer: 'html', editor: false }];

export const Grid = ({ scoreRenderer }) => (
  <div>
    <Chart renderer={scoreRenderer} editor="none" />
    <HotTable columns={columns}>
      <HotColumn data="score" hotRenderer={scoreRenderer} hotEditor="numeric" />
      <HotColumn data="id" editor={false} />
    </HotTable>
    <Chart editor={scoreRenderer} />
    <HotTable columns={columns} placeholder={<Chart editor={scoreRenderer} />} />
  </div>
);
