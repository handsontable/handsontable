import {
  getVisibleVerticalRange,
  getVerticalRoom,
  type VisibleVerticalRange,
} from 'handsontable/editors/utils/visibleVerticalRange';
import {
  getWindowScrollInlineMetrics,
  type WindowScrollInlineMetrics,
} from 'handsontable/editors/utils/windowScrollInlineMetrics';
import Handsontable from 'handsontable';

// The legacy paths ship declaration files: their types stay importable from there, not only the
// functions (the runtime half is pinned by `legacyGeometryPaths.unit.ts`).
const hot = new Handsontable(document.createElement('div'), {});

const range: VisibleVerticalRange = getVisibleVerticalRange({ top: 0, height: 100 }, 800);
const rangeTop: number = range.top;
const rangeBottom: number = range.bottom;
const room: { spaceAbove: number, spaceBelow: number } =
  getVerticalRoom({ top: 10, bottom: 30 }, { top: 0, height: 100 }, 800);
const metrics: WindowScrollInlineMetrics = getWindowScrollInlineMetrics(hot);
const inlineStartOffset: number = metrics.inlineStartOffset;
const viewportWidth: number = metrics.viewportWidth;
