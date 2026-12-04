import { getIntersectionOfArrays } from '../../../helpers/array';
import { isObjectEqual, isKeyValueObject } from '../../../helpers/object';
import { isJSON } from '../../../helpers/string';

/**
 * Retrieves checkbox element from the item element.
 *
 * @param {HTMLLIElement} itemElement Parent element.
 * @returns {HTMLInputElement|null}
 */
export function getCheckboxElement(itemElement: HTMLLIElement): HTMLInputElement | null {
  return itemElement.querySelector('input[type="checkbox"]');
}

/**
 * Parses a stringified value and returns a JavaScript value when possible.
 *
 * @param {string} value Value originating from the textarea or dataset.
 * @returns {*}
 */
export function parseStringifiedValue(value: unknown): unknown {
  return typeof value === 'string' && isJSON(value) ? JSON.parse(value) : value;
}

/**
 * Returns an array containing only values present in both provided arrays.
 *
 * @param {Array} valuesArray Values currently selected in the editor.
 * @param {Array} source Array of available source items.
 * @returns {Array}
 */
export function getValuesIntersection(valuesArray: unknown[], source: unknown[]): unknown[] {
  return getIntersectionOfArrays(
    valuesArray as (string | number)[],
    source as (string | number)[],
    (a, b) => JSON.stringify(a) === JSON.stringify(b)
  );
}

/**
 * Checks if an array contains a value using JSON.stringify for comparison.
 *
 * @param {Array} array Array of values.
 * @param {string|object} element Value to check.
 * @returns {boolean}
 */
export function includesValue(array: unknown[], element: unknown): boolean {
  if (isKeyValueObject(element)) {
    return Array.isArray(array) && array.some(
      (value) => {
        return isKeyValueObject(value) ? isObjectEqual(value as object, element as object) : value === element;
      }
    );
  }

  return array.includes(element);
}

/**
 * Tells whether a validated value is the set of picks the editor holds, in the same order. Each pick is compared
 * by its key: the cell type's `valueSetter` can turn a plain value into a `{ key, value }` entry, and the write
 * path can store a copy, so neither the form nor the identity of the validated value says which save it answers.
 *
 * @param {*} value The value the validator answered for.
 * @param {Array} selectedItems The picks the editor holds.
 * @returns {boolean}
 */
export function isSameSelection(value: unknown, selectedItems: unknown[]): boolean {
  if (!Array.isArray(value) || value.length !== selectedItems.length) {
    return false;
  }

  const toKey = (item: unknown): unknown => (isKeyValueObject(item) ? (item as { key: unknown }).key : item);

  return isObjectEqual(value.map(toKey), selectedItems.map(toKey));
}
