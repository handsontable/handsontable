import Handsontable from 'handsontable';
import { HotTable, HotColumn } from '@handsontable/react-wrapper';

const US_DATE = 'MM/DD/YYYY';

new Handsontable(document.createElement('div'), {
  columns: [
    { type: 'date', dateFormat: US_DATE },
    { type: 'date', dateFormat: 'DD/MM/YYYY', locale: 'de-DE' },
    { type: 'date', dateFormat: 'YYYY/MM/DD' },
    { type: 'time', timeFormat: 'HH:mm:ss' },
  ],
});

export const Grid = () => (
  <HotTable>
    <HotColumn type="date" dateFormat="DD.MM.YYYY" />
    <HotColumn type="date" dateFormat="DD/MM/YYYY" locale="en-GB" />
  </HotTable>
);
