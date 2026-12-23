import Handsontable from 'handsontable';

// The old name was hot.view.wt.
export function read(hot: any, preview: any) {
  return [hot.view._wt.wtTable, preview.wt, hot.view.wtSettings, Handsontable.version];
}
