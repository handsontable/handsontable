/**
 * The class names of the Filters panel: one BEM block, `ht-filters-panel`, and the block of the list of conditions,
 * `ht-filters-condition-list`.
 *
 * Every element also keeps the class name it had in 19.x (`LEGACY_*`). Those are deprecated since 20.0 and are
 * removed in 21.0: a stylesheet or a selector that reads them keeps working until then, and the theme stylesheets
 * style both names.
 */
export const PANEL_CLASS = 'ht-filters-panel';
export const PANEL_CONDITION_CLASS = 'ht-filters-panel__condition';
export const PANEL_CONDITION_BORDERED_MODIFIER = 'ht-filters-panel__condition--bordered';
export const PANEL_OPERATORS_CLASS = 'ht-filters-panel__operators';
export const PANEL_VALUES_CLASS = 'ht-filters-panel__values';
export const PANEL_ACTIONS_CLASS = 'ht-filters-panel__actions';
export const PANEL_LABEL_CLASS = 'ht-filters-panel__label';
export const PANEL_SELECT_CLASS = 'ht-filters-panel__select';
export const PANEL_INPUT_CLASS = 'ht-filters-panel__input';
export const PANEL_INPUT_ICON_CLASS = 'ht-filters-panel__input-icon';
export const PANEL_OPERATOR_OPTION_CLASS = 'ht-filters-panel__operator-option';
export const PANEL_OPERATOR_ICON_CLASS = 'ht-filters-panel__operator-icon';
export const PANEL_VALUE_FILTER_CLASS = 'ht-filters-panel__value-filter';
export const PANEL_SEARCH_CLASS = 'ht-filters-panel__search';
export const PANEL_SELECTION_CLASS = 'ht-filters-panel__selection';
export const PANEL_SELECT_ALL_CLASS = 'ht-filters-panel__select-all';
export const PANEL_SELECT_NONE_CLASS = 'ht-filters-panel__select-none';
export const PANEL_BUTTON_CLASS = 'ht-filters-panel__button';
export const PANEL_BUTTON_OK_MODIFIER = 'ht-filters-panel__button--ok';
export const PANEL_BUTTON_CANCEL_MODIFIER = 'ht-filters-panel__button--cancel';
export const CONDITION_LIST_CLASS = 'ht-filters-condition-list';

/**
 * @deprecated Since 20.0.0. Removed in 21.0.0. Use `PANEL_CONDITION_CLASS`.
 */
export const LEGACY_CONDITION_CLASS = 'htFiltersMenuCondition';
/**
 * @deprecated Since 20.0.0. Removed in 21.0.0. Use `PANEL_CONDITION_BORDERED_MODIFIER`.
 */
export const LEGACY_CONDITION_BORDERED_CLASS = 'border';
/**
 * @deprecated Since 20.0.0. Removed in 21.0.0. Use `PANEL_OPERATORS_CLASS`.
 */
export const LEGACY_OPERATORS_CLASS = 'htFiltersMenuOperators';
/**
 * @deprecated Since 20.0.0. Removed in 21.0.0. Use `PANEL_VALUES_CLASS`.
 */
export const LEGACY_VALUES_CLASS = 'htFiltersMenuValue';
/**
 * @deprecated Since 20.0.0. Removed in 21.0.0. Use `PANEL_ACTIONS_CLASS`.
 */
export const LEGACY_ACTIONS_CLASS = 'htFiltersMenuActionBar';
/**
 * @deprecated Since 20.0.0. Removed in 21.0.0. Use `PANEL_LABEL_CLASS`.
 */
export const LEGACY_LABEL_CLASS = 'htFiltersMenuLabel';
/**
 * @deprecated Since 20.0.0. Removed in 21.0.0. Use `PANEL_SELECT_CLASS`.
 */
export const LEGACY_SELECT_CLASS = 'htUISelect';
/**
 * @deprecated Since 20.0.0. Removed in 21.0.0. Use `PANEL_INPUT_CLASS`, or `PANEL_BUTTON_CLASS` for a button.
 */
export const LEGACY_INPUT_CLASS = 'htUIInput';
/**
 * @deprecated Since 20.0.0. Removed in 21.0.0. Use `PANEL_INPUT_ICON_CLASS`.
 */
export const LEGACY_INPUT_ICON_CLASS = 'htUIInputIcon';
/**
 * @deprecated Since 20.0.0. Removed in 21.0.0. Use `PANEL_OPERATOR_OPTION_CLASS`.
 */
export const LEGACY_RADIO_CLASS = 'htUIRadio';
/**
 * @deprecated Since 20.0.0. Removed in 21.0.0. Use `PANEL_OPERATOR_ICON_CLASS`.
 */
export const LEGACY_RADIO_ICON_CLASS = 'htUIRadioIcon';
/**
 * @deprecated Since 20.0.0. Removed in 21.0.0. Use `PANEL_VALUE_FILTER_CLASS`.
 */
export const LEGACY_VALUE_FILTER_CLASS = 'htUIMultipleSelect';
/**
 * @deprecated Since 20.0.0. Removed in 21.0.0. Use `PANEL_SEARCH_CLASS`.
 */
export const LEGACY_SEARCH_CLASS = 'htUIMultipleSelectSearch';
/**
 * @deprecated Since 20.0.0. Removed in 21.0.0. Use `PANEL_SELECTION_CLASS`.
 */
export const LEGACY_SELECTION_CLASS = 'htUISelectionControls';
/**
 * @deprecated Since 20.0.0. Removed in 21.0.0. Use `PANEL_SELECT_ALL_CLASS`.
 */
export const LEGACY_SELECT_ALL_CLASS = 'htUISelectAll';
/**
 * @deprecated Since 20.0.0. Removed in 21.0.0. Use `PANEL_SELECT_NONE_CLASS`.
 */
export const LEGACY_SELECT_NONE_CLASS = 'htUIClearAll';
/**
 * @deprecated Since 20.0.0. Removed in 21.0.0. Use `PANEL_BUTTON_CLASS`.
 */
export const LEGACY_BUTTON_CLASS = 'htUIButton';
/**
 * @deprecated Since 20.0.0. Removed in 21.0.0. Use `PANEL_BUTTON_OK_MODIFIER`.
 */
export const LEGACY_BUTTON_OK_CLASS = 'htUIButtonOK';
/**
 * @deprecated Since 20.0.0. Removed in 21.0.0. Use `PANEL_BUTTON_CANCEL_MODIFIER`.
 */
export const LEGACY_BUTTON_CANCEL_CLASS = 'htUIButtonCancel';
/**
 * @deprecated Since 20.0.0. Removed in 21.0.0. Use `CONDITION_LIST_CLASS`.
 */
export const LEGACY_CONDITION_LIST_CLASSES = 'htSelectUI htFiltersConditionsMenu';
