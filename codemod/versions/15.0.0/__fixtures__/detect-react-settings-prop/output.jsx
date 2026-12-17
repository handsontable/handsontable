import { HotTable } from '@handsontable/react';

const settings = { colHeaders: true };

// TODO(handsontable-codemod 15.0.0/react-settings-prop): Pass each option as a prop of its own when you move to @handsontable/react-wrapper. See https://handsontable.com/docs/javascript-data-grid/migration-from-14.6-to-15.0#removal-of-settings-property
export const ByName = () => (
  <HotTable settings={settings} />
);

// TODO(handsontable-codemod 15.0.0/react-settings-prop): Pass each option as a prop of its own when you move to @handsontable/react-wrapper. See https://handsontable.com/docs/javascript-data-grid/migration-from-14.6-to-15.0#removal-of-settings-property
export const Inline = () => <HotTable data={[]} settings={{ rowHeaders: true }} />;
