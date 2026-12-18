import { HotTable, HotColumn } from '@handsontable/react-wrapper';

export const Grid = ({ Score }) => <HotTable><HotColumn data="score" renderer={Score} /></HotTable>;
