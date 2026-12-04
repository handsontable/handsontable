import { HotTable } from '@handsontable/react-wrapper';
import 'handsontable/languages/sr-SP';

export const Grid = () => (
  <>
    <HotTable data={[[1]]} language="sr-SP" />
    <HotTable data={[[1]]} language={'sr-SP'} />
    <HotTable settings={{ data: [[1]], language: 'sr-SP' }} />
    <HotTable data={[[1]]} language="pl-PL" />
  </>
);
