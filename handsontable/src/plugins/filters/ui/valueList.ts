import { createValueList as createSharedValueList } from '../../../utils/ui/valueList/valueList';
import type { ValueList, ValueListOptions } from '../../../utils/ui/valueList/types';

export type { ValueList, ValueListItem, ValueListOptions } from '../../../utils/ui/valueList/types';

/**
 * The block class of the "Filter by value" list. Its values carry `ht-filters-value-list__item`.
 */
const FILTERS_VALUE_LIST_CLASS_NAME = 'ht-filters-value-list';

/**
 * Creates the list of the "Filter by value" section: the shared value list of the UI layer
 * (`utils/ui/valueList/`) under the class names of the Filters menu.
 *
 * @param {ValueListOptions} options The list options.
 * @returns {ValueList}
 */
export function createValueList(options: ValueListOptions): ValueList {
  return createSharedValueList({ ...options, className: FILTERS_VALUE_LIST_CLASS_NAME });
}
