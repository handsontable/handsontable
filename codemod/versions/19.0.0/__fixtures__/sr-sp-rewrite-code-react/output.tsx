import { HotTable } from '@handsontable/react-wrapper';
import 'handsontable/languages/sr-Latn-RS';

export const Grid = () => (
  <>
    <HotTable data={[[1]]} language="sr-Latn-RS" />
    <HotTable data={[[1]]} language={'sr-Latn-RS'} />
    <HotTable settings={{ data: [[1]], language: 'sr-Latn-RS' }} />
    <HotTable data={[[1]]} language="pl-PL" />
  </>
);
