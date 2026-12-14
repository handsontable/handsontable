const counters: WeakMap<object, number> = new WeakMap();

/**
 * Creates an id that is unique in the document for one grid instance. Two grids on one page, or
 * two controls of one grid, never share an id.
 *
 * @param {object} hot The Handsontable instance.
 * @param {string} prefix What the id is for, such as `filter-value`.
 * @returns {string}
 */
export function createControlId(hot: { guid: string }, prefix: string): string {
  const next = (counters.get(hot) ?? 0) + 1;

  counters.set(hot, next);

  return `${hot.guid}-${prefix}-${next}`;
}
