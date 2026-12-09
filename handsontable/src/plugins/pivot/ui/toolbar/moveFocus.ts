import type { PivotConfig } from '../../engine';
import type { AxisZone, ChipRef } from '../common/actions';

const AXES: readonly AxisZone[] = ['rows', 'columns'];

/**
 * Returns the index a value has after a move, in a list that holds the same values in a new order.
 * Values may repeat, so the place is the one that gives the old list back when the value is taken out.
 *
 * @param {string[]} before The values before the move, serialized.
 * @param {string[]} after The values after the move, serialized.
 * @param {number} index The index of the moved value before the move.
 * @returns {number}
 */
function movedValueIndex(before: string[], after: string[], index: number): number {
  const rest = before.filter((_, i) => i !== index).join('\n');
  const places = after
    .map((_, place) => place)
    .filter(place => after[place] === before[index] && after.filter((_, i) => i !== place).join('\n') === rest);

  // Two equal values side by side match at both places: the one that is not the old place is the move.
  return places.find(place => place !== index) ?? index;
}

/**
 * Returns the focus id of a pill's label after a pick of its "Move" menu: `chip:<zone>:<key>`, where the
 * key is the field on an axis and the index in Values. A pill that did not move keeps its id.
 *
 * @param {ChipRef} chip The pill the menu was opened from, as it was before the move.
 * @param {PivotConfig} before The layout before the move.
 * @param {PivotConfig} after The layout after the move.
 * @returns {string}
 */
export function movedFocusId(chip: ChipRef, before: PivotConfig, after: PivotConfig): string {
  if (chip.zone !== 'values') {
    const axis = AXES.find(zone => after[zone].includes(chip.field));

    if (axis) {
      return `chip:${axis}:${chip.field}`;
    }

    // "Move to Values" puts the field at the end of Values.
    return after.values.length > before.values.length
      ? `chip:values:${after.values.length - 1}`
      : `chip:${chip.zone}:${chip.field}`;
  }

  const field = before.values[chip.index]?.field;

  if (field !== undefined && after.values.length < before.values.length) {
    // "Move to Rows" or "Move to Columns": the axis that gained the field, else the one that had it.
    const axis = AXES.find(zone => after[zone].includes(field) && !before[zone].includes(field))
      ?? AXES.find(zone => after[zone].includes(field));

    return axis ? `chip:${axis}:${field}` : `chip:values:${chip.index}`;
  }

  const serialize = (config: PivotConfig): string[] => config.values.map(value => JSON.stringify(value));

  return `chip:values:${movedValueIndex(serialize(before), serialize(after), chip.index)}`;
}
