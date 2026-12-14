/**
 * Legacy path, kept with no warning: the code moved to `utils/ui/popup/placement/geometry.ts`, which
 * every placement reads. The package ships this module's declaration file, so a caller may still import
 * it from here. Add code there, never here.
 */
export { getWindowScrollInlineMetrics } from '../../utils/ui/popup/placement/geometry';
export type { WindowScrollInlineMetrics } from '../../utils/ui/popup/placement/geometry';
