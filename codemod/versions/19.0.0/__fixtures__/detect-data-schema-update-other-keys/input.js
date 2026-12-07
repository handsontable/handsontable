import Handsontable from 'handsontable';

const hot = new Handsontable(document.querySelector('#grid'), { data: [{ id: 1 }], dataSchema: { id: null } });

hot.updateSettings({ colHeaders: true });
hot.updateSettings({ data: [{ id: 2 }] });
hot.updateSettings({ dataSchema: { id: null, name: null } });
hot.updateSettings(nextSettings());
