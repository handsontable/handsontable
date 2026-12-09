import type { FieldDescriptor, PivotConfig } from '../../engine';
import type { ConfigZone } from './actions';
import { fieldLabel, valueChipLabels } from './labels';
import type { PivotLabels } from './labels';

const ZONES: readonly ConfigZone[] = ['rows', 'columns', 'values'];

/**
 * A field in a zone of one config.
 */
interface Entry {
  zone: ConfigZone;
  field: string;
  /**
   * The index in the zone.
   */
  index: number;
}

/**
 * Returns the field keys of a zone, in order. Values may repeat a field.
 *
 * @param {PivotConfig} config The config.
 * @param {string} zone The zone.
 * @returns {string[]}
 */
function keysOf(config: PivotConfig, zone: ConfigZone): string[] {
  return zone === 'values' ? config.values.map(value => value.field) : config[zone];
}

/**
 * Returns the entries of `to` that `from` does not hold, per zone, counting copies.
 *
 * @param {PivotConfig} from The config to compare with.
 * @param {PivotConfig} to The config whose extra entries are returned.
 * @returns {Entry[]}
 */
function extraEntries(from: PivotConfig, to: PivotConfig): Entry[] {
  return ZONES.flatMap((zone) => {
    const left = keysOf(from, zone).slice();

    return keysOf(to, zone).flatMap((field, index): Entry[] => {
      const at = left.indexOf(field);

      if (at >= 0) {
        left.splice(at, 1);

        return [];
      }

      return [{ zone, field, index }];
    });
  });
}

/**
 * Tells whether two lists hold the same keys in the same order.
 *
 * @param {string[]} a The first list.
 * @param {string[]} b The second list.
 * @returns {boolean}
 */
function sameOrder(a: string[], b: string[]): boolean {
  return a.length === b.length && a.every((key, index) => key === b[index]);
}

/**
 * Returns the label of an entry of `config`: a field's label on an axis, the chip text of a value.
 *
 * @param {Entry} entry The entry.
 * @param {PivotConfig} config The config the entry is in.
 * @param {FieldDescriptor[]} fields The fields that give the labels.
 * @returns {string}
 */
function labelOf(entry: Entry, config: PivotConfig, fields: FieldDescriptor[]): string {
  return entry.zone === 'values'
    ? valueChipLabels(config.values, fields)[entry.index] ?? entry.field
    : fieldLabel(entry.field, fields);
}

/**
 * Finds the entry that changed its place in a zone whose keys stayed the same.
 *
 * @param {PivotConfig} previous The config before the change.
 * @param {PivotConfig} next The config after the change.
 * @returns {Entry|null}
 */
function reordered(previous: PivotConfig, next: PivotConfig): Entry | null {
  for (const zone of ZONES) {
    const before = keysOf(previous, zone);
    const after = keysOf(next, zone);
    const from = before.findIndex((key, index) => key !== after[index]);

    if (from >= 0) {
      // The first place that differs holds, before the change, a field that moved down, or, after
      // it, a field that moved up. It moved down when the lists match without it.
      const rest = before.filter((_, i) => i !== from);
      const to = after.findIndex((key, i) => (
        i > from && key === before[from] && sameOrder(rest, after.filter((_, j) => j !== i))
      ));
      const index = to >= 0 ? to : from;

      return { zone, field: after[index] as string, index };
    }
  }

  return null;
}

/**
 * Describes a change of the layout for a screen reader, as one message: rows and columns swapped, a
 * field moved (to another zone or within its zone, with its position), fields added to a zone, or
 * fields removed. Returns `null` for a change that moves no field (an aggregation, totals, a
 * grouping that keeps the same fields). A host announces the result once per user action.
 *
 * @param {PivotLabels} labels The translated labels.
 * @param {PivotConfig} previous The config before the change.
 * @param {PivotConfig} next The config after the change.
 * @param {FieldDescriptor[]} fields The fields that give the labels: the ones before and after the
 * change, since a date grouping adds and removes fields.
 * @returns {string|null}
 */
export function describeChange(
  labels: PivotLabels, previous: PivotConfig, next: PivotConfig, fields: FieldDescriptor[],
): string | null {
  const added = extraEntries(previous, next);
  const removed = extraEntries(next, previous);

  if (added.length === 0 && removed.length === 0) {
    const moved = reordered(previous, next);

    return moved ? labels.announce.moved(
      labelOf(moved, next, fields), moved.zone, moved.index + 1, keysOf(next, moved.zone).length
    ) : null;
  }

  // One field on one axis reads better as a move.
  const swapped = next.rows.length + next.columns.length > 1
    && sameOrder(previous.rows, next.columns) && sameOrder(previous.columns, next.rows)
    && sameOrder(keysOf(previous, 'values'), keysOf(next, 'values'));

  if (swapped) {
    return labels.announce.swapped();
  }

  const first = added[0];

  if (first && added.length === 1 && removed.some(entry => entry.field === first.field)) {
    return labels.announce.moved(
      labelOf(first, next, fields), first.zone, first.index + 1, keysOf(next, first.zone).length
    );
  }

  if (first) {
    const names = added.filter(entry => entry.zone === first.zone).map(entry => labelOf(entry, next, fields));

    return labels.announce.added(names.join(', '), first.zone);
  }

  const gone = removed[0] as Entry;
  const names = [...new Set(removed.map(entry => labelOf(entry, previous, fields)))].join(', ');

  return removed.every(entry => entry.zone === gone.zone)
    ? labels.announce.removed(names, gone.zone)
    : labels.announce.removedField(names);
}
