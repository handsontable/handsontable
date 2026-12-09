import Handsontable from 'handsontable';
import { HotTable, HotColumn } from '@handsontable/react-wrapper';

const US_DATE = 'MM/DD/YYYY';

new Handsontable(document.createElement('div'), {
  columns: [
    // TODO(handsontable-codemod 18.0.0/moment-date-format): Replace the string dateFormat with an Intl.DateTimeFormat object. See https://handsontable.com/docs/javascript-data-grid/migration-from-17.1-to-18.0#migrate-date-and-time-cells-to-iso-8601-format
    { type: 'date', dateFormat: US_DATE },
    // TODO(handsontable-codemod 18.0.0/moment-date-format): Replace the string dateFormat with an Intl.DateTimeFormat object. See https://handsontable.com/docs/javascript-data-grid/migration-from-17.1-to-18.0#migrate-date-and-time-cells-to-iso-8601-format
    { type: 'date', dateFormat: 'DD/MM/YYYY', locale: 'de-DE' },
    // TODO(handsontable-codemod 18.0.0/moment-date-format): Replace the string dateFormat with an Intl.DateTimeFormat object. See https://handsontable.com/docs/javascript-data-grid/migration-from-17.1-to-18.0#migrate-date-and-time-cells-to-iso-8601-format
    { type: 'date', dateFormat: 'YYYY/MM/DD' },
    // TODO(handsontable-codemod 18.0.0/moment-time-format): Replace the string timeFormat with an Intl.DateTimeFormat object. See https://handsontable.com/docs/javascript-data-grid/migration-from-17.1-to-18.0#migrate-date-and-time-cells-to-iso-8601-format
    { type: 'time', timeFormat: 'HH:mm:ss' },
  ],
});

export const Grid = () => (
  <HotTable>
    {/* TODO(handsontable-codemod 18.0.0/moment-date-format): Replace the string dateFormat with an Intl.DateTimeFormat object. See https://handsontable.com/docs/javascript-data-grid/migration-from-17.1-to-18.0#migrate-date-and-time-cells-to-iso-8601-format */}
    <HotColumn type="date" dateFormat="DD.MM.YYYY" />
    {/* TODO(handsontable-codemod 18.0.0/moment-date-format): Replace the string dateFormat with an Intl.DateTimeFormat object. See https://handsontable.com/docs/javascript-data-grid/migration-from-17.1-to-18.0#migrate-date-and-time-cells-to-iso-8601-format */}
    <HotColumn type="date" dateFormat="DD/MM/YYYY" locale="en-GB" />
  </HotTable>
);
