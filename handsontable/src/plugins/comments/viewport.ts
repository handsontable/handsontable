/**
 * Viewport helpers for the Comments plugin editor. They live in the placement engine
 * (`utils/ui/popup/placement/rules/overflow.ts`); this module re-exports them for code that imports
 * them from here.
 *
 * @private
 */
export {
  VIEWPORT_MARGIN,
  shrinkSizeToViewport,
  clampPositionToViewport,
} from '../../utils/ui/popup/placement/rules/overflow';
