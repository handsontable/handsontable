import Handsontable from 'handsontable';

export function read(hot: Handsontable) {
  // TODO(handsontable-codemod 12.0.0/view-wt): Rename view.wt to view._wt, or stop using it. See https://handsontable.com/docs/javascript-data-grid/migration-from-11.1-to-12.0#avoid-referring-to-_wt
  const { wt } = hot.view;

  // TODO(handsontable-codemod 12.0.0/view-wt): Rename view.wt to view._wt, or stop using it. See https://handsontable.com/docs/javascript-data-grid/migration-from-11.1-to-12.0#avoid-referring-to-_wt
  return [wt, hot.view.wt.wtTable, hot.view!.wt];
}

// TODO(handsontable-codemod 12.0.0/view-wt): Rename view.wt to view._wt, or stop using it. See https://handsontable.com/docs/javascript-data-grid/migration-from-11.1-to-12.0#avoid-referring-to-_wt
export const table = (hot: any) => hot?.view?.wt.wtOverlays;
