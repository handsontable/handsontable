/**
 * The class names of a menu's DOM: one BEM block, `ht-menu`, as the shared UI layer names its own blocks
 * (`ht-list`, `ht-select`, `ht-popup`).
 *
 * Every element also keeps the class name it had in 19.x (`LEGACY_*`). Those are deprecated since 20.0 and are
 * removed in 21.0: a stylesheet or a selector that reads them keeps working until then. The theme stylesheets read
 * the new names only.
 */
export const MENU_CLASS = 'ht-menu';
export const MENU_SUBMENU_MODIFIER = 'ht-menu--submenu';
export const MENU_LIST_CLASS = 'ht-menu__list';
export const MENU_ITEM_CLASS = 'ht-menu__item';
export const MENU_ITEM_SEPARATOR_MODIFIER = 'ht-menu__item--separator';
export const MENU_ITEM_DISABLED_MODIFIER = 'ht-menu__item--disabled';
export const MENU_ITEM_SUBMENU_MODIFIER = 'ht-menu__item--submenu';
export const MENU_ITEM_CUSTOM_MODIFIER = 'ht-menu__item--custom';
export const MENU_ITEM_UNSELECTABLE_MODIFIER = 'ht-menu__item--unselectable';
/**
 * An item that draws the check mark. The mixed state does not set it.
 */
export const MENU_ITEM_CHECKED_MODIFIER = 'ht-menu__item--checked';
export const MENU_LABEL_CLASS = 'ht-menu__label';
export const MENU_MARK_CLASS = 'ht-menu__mark';
export const MENU_MARK_CHECKED_MODIFIER = 'ht-menu__mark--checked';
export const MENU_MARK_MIXED_MODIFIER = 'ht-menu__mark--mixed';
export const MENU_SUBMENU_ICON_CLASS = 'ht-menu__submenu-icon';
export const MENU_SECTIONS_CLASS = 'ht-menu__sections';
export const MENU_SECTION_CLASS = 'ht-menu__section';
export const MENU_SECTION_TITLE_CLASS = 'ht-menu__section-title';
export const MENU_SECTION_TITLE_HIDDEN_MODIFIER = 'ht-menu__section-title--hidden';

/**
 * The attribute the current item carries (the item with the keyboard focus), as the options of a listbox of the
 * shared UI layer carry it.
 */
export const MENU_ITEM_ACTIVE_ATTRIBUTE = 'data-ht-active';

/**
 * @deprecated Since 20.0.0. Removed in 21.0.0. Use `MENU_CLASS`.
 */
export const LEGACY_MENU_CLASS = 'htMenu';
/**
 * @deprecated Since 20.0.0. Removed in 21.0.0. Use the modifiers of `MENU_ITEM_CLASS`.
 */
export const LEGACY_SEPARATOR_CLASS = 'htSeparator';
/**
 * @deprecated Since 20.0.0. Removed in 21.0.0.
 */
export const LEGACY_DISABLED_CLASS = 'htDisabled';
/**
 * @deprecated Since 20.0.0. Removed in 21.0.0.
 */
export const LEGACY_SUBMENU_CLASS = 'htSubmenu';
/**
 * @deprecated Since 20.0.0. Removed in 21.0.0.
 */
export const LEGACY_CUSTOM_CLASS = 'htCustomMenuRenderer';
/**
 * @deprecated Since 20.0.0. Removed in 21.0.0.
 */
export const LEGACY_UNSELECTABLE_CLASS = 'htSelectionDisabled';
/**
 * @deprecated Since 20.0.0. Removed in 21.0.0. Use `MENU_ITEM_ACTIVE_ATTRIBUTE`.
 */
export const LEGACY_CURRENT_CLASS = 'current';
/**
 * @deprecated Since 20.0.0. Removed in 21.0.0. Use `MENU_LABEL_CLASS`.
 */
export const LEGACY_LABEL_CLASS = 'htItemWrapper';
/**
 * @deprecated Since 20.0.0. Removed in 21.0.0. Use `MENU_MARK_CHECKED_MODIFIER`.
 */
export const LEGACY_CHECKED_MARK_CLASS = 'selected';
/**
 * @deprecated Since 20.0.0. Removed in 21.0.0. Use `MENU_MARK_MIXED_MODIFIER`.
 */
export const LEGACY_MIXED_MARK_CLASS = 'htMixed';
/**
 * @deprecated Since 20.0.0. Removed in 21.0.0. Use `MENU_SUBMENU_ICON_CLASS`.
 */
export const LEGACY_SUBMENU_ICON_CLASS = 'htSubmenuIcon';

/**
 * The state class names an item takes on a render, new and legacy, which a later render of the same `li` removes.
 */
export const ITEM_STATE_CLASS_NAMES = [
  MENU_ITEM_SEPARATOR_MODIFIER, MENU_ITEM_DISABLED_MODIFIER, MENU_ITEM_SUBMENU_MODIFIER, MENU_ITEM_CUSTOM_MODIFIER,
  MENU_ITEM_UNSELECTABLE_MODIFIER, MENU_ITEM_CHECKED_MODIFIER,
  LEGACY_SEPARATOR_CLASS, LEGACY_DISABLED_CLASS, LEGACY_SUBMENU_CLASS,
  LEGACY_CUSTOM_CLASS, LEGACY_UNSELECTABLE_CLASS,
];
