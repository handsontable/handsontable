import type EventManager from '../../eventManager';
import type { IconHost } from '../../themes/engine/icons';

/**
 * What every factory of the layer gets from its owner. One object, built once per owner from the
 * Handsontable instance, so a factory never reaches for a global and never decides on its own
 * whether to write ARIA.
 */
export interface UiContext {
  /**
   * The document to build the nodes in (`hot.rootDocument`), so a grid in an iframe or a shadow
   * root gets nodes of its own realm.
   */
  rootDocument: Document;
  /**
   * The owner's event manager. Every listener of a factory goes through it, so the owner's
   * teardown removes them all.
   */
  eventManager: EventManager;
  /**
   * The grid's `ariaTags` setting. With `false`, a factory writes no `role` and no ARIA state
   * (`aria-expanded`, `aria-pressed`, `aria-selected`, `aria-checked`, `aria-invalid`,
   * `aria-disabled`, `aria-activedescendant`, `aria-setsize`, `aria-posinset`, `aria-controls`,
   * `aria-haspopup`, `aria-autocomplete`). Names stay: a visible `label`, a `legend`, and the
   * `aria-label` of a control that has no visible text are written either way, as the sheets bar
   * does today. Native semantics (`button`, `input`, `label`) are not affected.
   */
  ariaTags: boolean;
  /**
   * The Handsontable instance whose theme draws the icons. Without it an icon is the theme's plain
   * glyph class, which ignores a custom icon mapping.
   */
  iconHost?: IconHost;
}
