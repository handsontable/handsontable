import Handsontable from 'handsontable';

export function read(hot: Handsontable) {
  const { wt } = hot.view;

  return [wt, hot.view.wt.wtTable, hot.view!.wt];
}

export const table = (hot: any) => hot?.view?.wt.wtOverlays;
