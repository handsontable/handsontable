import { groupedKey } from './dateGroups';
import { DATE_UNITS, type DateUnit } from './dateUnits';
import { showAsField, type FieldSubtotals, type PivotConfig, type ShowAs, type ValueSpec } from './types';

type AxisZone = 'rows' | 'columns';

/**
 * The key that stands for `unit` under `units`: the date key for the finest unit, else the added key.
 */
function keyOf(field: string, units: readonly DateUnit[], unit: DateUnit): string {
  return unit === units[units.length - 1] ? field : groupedKey(field, unit);
}

/**
 * The unit a key of the date stands for under `units`: `'raw'` for the ungrouped date field itself,
 * `null` for a key of another field (or an added key whose unit is not grouped).
 */
function unitOf(field: string, units: readonly DateUnit[], key: string): DateUnit | 'raw' | null {
  if (key === field) {
    return units.length === 0 ? 'raw' : units[units.length - 1] as DateUnit;
  }

  const unit = key.startsWith(`${field}#`) ? key.slice(field.length + 1) as DateUnit : null;

  return unit !== null && units.slice(0, -1).includes(unit) ? unit : null;
}

/**
 * Maps each key of the date `field` under the units `before` to its key under `after` (`null`: its
 * unit goes away): a unit that stays keeps its meaning under its new key (the finest unit takes the
 * date key). The date key itself maps to itself when the date is or becomes ungrouped (raw dates).
 * Keys of other fields are not in the map. `regroupDate` moves zone entries, subtotals, and "Show
 * values as" bases with it; the controller moves field filters with it.
 */
export function dateKeyRenames(
  field: string, before: readonly DateUnit[], after: readonly DateUnit[]
): Map<string, string | null> {
  const rename = new Map<string, string | null>();

  for (const unit of before) {
    rename.set(keyOf(field, before, unit), after.includes(unit) ? keyOf(field, after, unit) : null);
  }

  if (before.length === 0 || after.length === 0) {
    rename.set(field, field);
  }

  return rename;
}

/**
 * A value over a regrouping: a value on the date key reads raw dates and stays; a value on an added
 * key follows its unit, and goes when its unit goes or becomes the finest (no added key); a "Show
 * values as" base field follows its unit, and the `showAs` goes when its base unit goes.
 */
function renameValue(value: ValueSpec, field: string, renamed: (key: string) => string | null): ValueSpec[] {
  let to: string | null = value.field;

  if (value.field !== field) {
    to = renamed(value.field);

    if (to === field) {
      to = null;
    }
  }

  if (to === null) {
    return [];
  }

  const base = value.showAs ? showAsField(value.showAs) : null;

  if (!value.showAs || base === null) {
    return [{ ...value, field: to }];
  }

  const nextBase = renamed(base);

  if (nextBase === null) {
    const { showAs: _dropped, ...rest } = value;

    return [{ ...rest, field: to }];
  }

  return [{ ...value, field: to, showAs: { ...value.showAs, field: nextBase } as ShowAs }];
}

/**
 * Returns `config` with the date field `field` grouped by `units` (`null` or empty: Ungroup), as
 * Excel's Group by does (`docs/specs/2026-11-12-pivot-date-grouping-design.md`, "Group by"):
 *
 * - A placed unit that stays keeps its place under its new key (the finest unit takes the date key).
 * - A unit that goes leaves every zone (with its value and subtotal settings).
 * - A new unit goes next to the date's other placed fields, in unit order, in the zone of the nearest
 *   placed unit; with none placed, into `zone` (when given). An ungrouped date field that is placed is
 *   replaced by every unit, coarse to fine, at its place.
 * - Ungroup leaves the date field where it is (raw dates again) and takes the added fields out.
 *
 * The result carries a whole `dateGroups` object (`{}` when nothing is grouped), so a partial
 * `setConfig` with it replaces the previous groups. Filters live outside the config: the controller
 * carries them over.
 */
export function regroupDate(
  config: PivotConfig, field: string, units: readonly DateUnit[] | null, zone?: AxisZone
): PivotConfig {
  const before = config.dateGroups?.[field] ?? [];
  const after = DATE_UNITS.filter(unit => units?.includes(unit));
  const placed: { zone: AxisZone; unit: DateUnit | 'raw' }[] = [];

  for (const axis of ['rows', 'columns'] as const) {
    for (const key of config[axis]) {
      const unit = unitOf(field, before, key);

      if (unit !== null) {
        placed.push({ zone: axis, unit });
      }
    }
  }

  const rename = dateKeyRenames(field, before, after);

  const renamed = (key: string): string | null => (rename.has(key) ? rename.get(key) as string | null : key);
  const axes = {
    rows: config.rows.map(renamed).filter((key): key is string => key !== null),
    columns: config.columns.map(renamed).filter((key): key is string => key !== null),
  };
  const added = after.filter(unit => !before.includes(unit));
  const rawPlaced = before.length === 0 ? placed.find(p => p.unit === 'raw') : undefined;

  if (rawPlaced && after.length > 0) {
    const list = axes[rawPlaced.zone];
    const at = list.indexOf(field);

    list.splice(at, 1, ...after.map(unit => keyOf(field, after, unit)));
  } else {
    for (const unit of added) {
      insertUnit(axes, field, after, unit, zone);
    }
  }

  const values = config.values.flatMap(value => renameValue(value, field, renamed));
  const groups = { ...config.dateGroups };

  if (after.length > 0) {
    groups[field] = after;
  } else {
    delete groups[field];
  }

  const next: PivotConfig = { ...config, ...axes, values, dateGroups: groups };

  if (config.totals) {
    const fieldSubtotals: Record<string, FieldSubtotals> = {};

    for (const [key, subtotals] of Object.entries(config.totals.fieldSubtotals)) {
      const to = renamed(key);

      if (to !== null) {
        fieldSubtotals[to] = subtotals;
      }
    }

    next.totals = { ...config.totals, fieldSubtotals };
  }

  return next;
}

/**
 * Inserts the key of a newly grouped `unit` next to the date's placed fields: in the zone of the
 * nearest placed unit, after the coarser ones and before the finer ones; with none placed, at the end
 * of `zone`.
 */
function insertUnit(
  axes: Record<AxisZone, string[]>,
  field: string,
  units: readonly DateUnit[],
  unit: DateUnit,
  zone: AxisZone | undefined
): void {
  const index = DATE_UNITS.indexOf(unit);
  const key = keyOf(field, units, unit);
  let nearest: { zone: AxisZone; distance: number } | null = null;

  for (const axis of ['rows', 'columns'] as const) {
    for (const placedKey of axes[axis]) {
      const placedUnit = unitOf(field, units, placedKey);

      if (placedUnit === null || placedUnit === 'raw' || placedKey === key) {
        continue;
      }

      const distance = Math.abs(DATE_UNITS.indexOf(placedUnit) - index);

      if (nearest === null || distance < nearest.distance) {
        nearest = { zone: axis, distance };
      }
    }
  }

  const target = nearest?.zone ?? zone;

  if (!target) {
    return;
  }

  const list = axes[target];
  let at = list.length;

  if (nearest) {
    const coarser = list.map((placedKey, i) => ({ i, unit: unitOf(field, units, placedKey) }))
      .filter(entry => entry.unit !== null && entry.unit !== 'raw' && DATE_UNITS.indexOf(entry.unit) < index);
    const finer = list.findIndex((placedKey) => {
      const placedUnit = unitOf(field, units, placedKey);

      return placedUnit !== null && placedUnit !== 'raw' && DATE_UNITS.indexOf(placedUnit) > index;
    });

    at = coarser.length > 0 ? (coarser[coarser.length - 1] as { i: number }).i + 1 : finer;
  }

  list.splice(at, 0, key);
}

/**
 * Returns the grouped dates none of whose fields (the date key or its `<date>#<unit>` keys) is in Rows
 * or Columns, has a value (a value on the date key reads raw dates and does not count), or is in
 * `filtered`. The controller ungroups them (`regroupDate(config, date, null)`): a grouping goes when
 * the date's last field leaves the zones (spec "Group by", the user's call 2026-11-17).
 */
export function unplacedDates(config: PivotConfig, filtered: ReadonlySet<string>): string[] {
  const groups = config.dateGroups;

  if (!groups) {
    return [];
  }

  const dates = Object.keys(groups);

  if (dates.length === 0) {
    return [];
  }

  const ofDate = (date: string, key: string): boolean => key === date || key.startsWith(`${date}#`);

  return dates.filter(date => !config.rows.some(key => ofDate(date, key))
    && !config.columns.some(key => ofDate(date, key))
    && !config.values.some(value => value.field !== date && ofDate(date, value.field))
    && ![...filtered].some(key => ofDate(date, key)));
}
