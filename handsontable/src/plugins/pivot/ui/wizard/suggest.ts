import type { FieldDescriptor } from '../../engine';
import { defaultZone } from '../common/actions';

/**
 * The cards of one step: the suggested field (or none), the best-suited cards shown at once (the
 * suggested one first), and the rest, folded under More fields. Every available field is in one of the lists.
 */
export interface Choices {
  suggested: string | null;
  best: string[];
  more: string[];
}

/**
 * Returns a field's distinct value count (`key => controller.getColumnGroupCount([key])`).
 */
export type DistinctCount = (key: string) => number;

/**
 * At most this many cards show before More fields, so each screen stays short.
 */
export const BEST_CARDS = 3;

/**
 * Tells whether a field holds years (by name): never suggested as a number to add up.
 */
export function isYearLike(field: FieldDescriptor): boolean {
  return /\byears?\b/i.test(field.label) || /year/i.test(field.key);
}

/**
 * Splits the available fields into the best cards (the suggested field first) and the rest.
 *
 * @param {FieldDescriptor[]} available The fields to choose from.
 * @param {FieldDescriptor} [suggested] The suggested field.
 * @param {FieldDescriptor[]} ranked The fields by rank.
 * @returns {Choices}
 */
function choose(
  available: FieldDescriptor[], suggested: FieldDescriptor | undefined, ranked: FieldDescriptor[],
): Choices {
  const best = [...new Set([...(suggested ? [suggested] : []), ...ranked].map(f => f.key))].slice(0, BEST_CARDS);

  return {
    suggested: suggested?.key ?? null,
    best,
    more: available.filter(f => !best.includes(f.key)).map(f => f.key),
  };
}

const byCount = (count: DistinctCount) => (a: FieldDescriptor, b: FieldDescriptor) => count(a.key) - count(b.key);

/**
 * Step 1, down the side: the fields `defaultZone` puts in Rows. The first one is suggested; the others
 * follow by fewest values. `used` are the fields at the other levels.
 */
export function suggestRows(fields: FieldDescriptor[], count: DistinctCount, used: string[]): Choices {
  const available = fields.filter(f => !used.includes(f.key));
  const fit = available.filter(f => defaultZone(f, count) === 'rows');

  return choose(available, fit[0], fit.slice().sort(byCount(count)));
}

/**
 * Step 2, across the top: the fields `defaultZone` puts in Columns (few-valued numbers) and the dates
 * (grouped by years and the like once picked), topped up with the text fields with the fewest values.
 * The first of them is suggested (Order date in the sample data). `used` are the fields down the side
 * and at the other levels.
 */
export function suggestColumns(fields: FieldDescriptor[], count: DistinctCount, used: string[]): Choices {
  const available = fields.filter(f => !used.includes(f.key));
  const fit = available.filter(f => f.kind === 'date' || defaultZone(f, count) === 'columns');
  const text = available.filter(f => f.kind === 'string').sort(byCount(count));

  return choose(available, fit[0], [...fit, ...text]);
}

/**
 * Step 3, numbers: the number fields `defaultZone` puts in Values, never a year-like one. The last one
 * is suggested, as the core's default layout does (Revenue in the sample data).
 */
export function suggestNumbers(fields: FieldDescriptor[], count: DistinctCount): Choices {
  const fit = fields.filter(f => defaultZone(f, count) === 'values' && !isYearLike(f));
  const suggested = fit[fit.length - 1];

  return choose(fields, suggested, fit.slice().reverse());
}

/**
 * Step 4, narrow down: text fields with the fewest values first; nothing is suggested ("No, show
 * everything" is the default). `used` are the fields that already have a filter.
 */
export function suggestFilters(fields: FieldDescriptor[], count: DistinctCount, used: string[]): Choices {
  const available = fields.filter(f => !used.includes(f.key));

  return choose(available, undefined, available.filter(f => f.kind !== 'number').sort(byCount(count)));
}
