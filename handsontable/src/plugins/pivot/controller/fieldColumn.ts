import type { HotInstance } from '../../../core/types';

const INDEX_KEY = /^(0|[1-9]\d*)$/;

/**
 * Returns the raw grid's visual column of a field key, or `null`. A key names a column's data prop
 * (`'region'` with `columns`), or, on a grid without `columns` (array rows, e.g. a stock blank sheet),
 * a column index as a string (`'0'`): `propToCol` hands such a string back unchanged, so it is looked
 * up as the number it spells.
 */
export function fieldColumn(raw: HotInstance, key: string): number | null {
  const visual = raw.propToCol(key);

  if (typeof visual === 'number') {
    return visual;
  }

  if (!INDEX_KEY.test(key)) {
    return null;
  }

  const byIndex = raw.propToCol(Number(key));

  return typeof byIndex === 'number' ? byIndex : null;
}
