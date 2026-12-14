import Handsontable from 'handsontable';

const hot = new Handsontable(document.querySelector('#grid'), { data: [{ id: 1, name: 'Ted' }] });

hot.updateSettings({ dataSchema: { id: null, name: null, email: null } });
// A call that passes no dataSchema (and no argument the tool cannot read) changes no schema, so it is not reported.
hot.updateSettings({ colHeaders: true });
