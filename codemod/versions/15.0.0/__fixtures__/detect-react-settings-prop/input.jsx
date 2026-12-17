import { HotTable } from '@handsontable/react';

const settings = { colHeaders: true };

export const ByName = () => (
  <HotTable settings={settings} />
);

export const Inline = () => <HotTable data={[]} settings={{ rowHeaders: true }} />;
