/**
 * A place in a part that a report entry is about.
 *
 * @typedef {object} Spot
 * @property {number|undefined} line One-based line inside the part's own source.
 * @property {number|undefined} column Column as the parser of the part counts it, when the rule knows it.
 */

/**
 * Every place an entry is about: each line of a collapsed group, or its one line.
 *
 * @param {import('../types.mjs').ReportInput} entry The entry as the transform reported it.
 * @returns {Spot[]} The places, in the order of `lines`.
 */
export function spotsOf(entry) {
  return Array.isArray(entry.lines)
    ? entry.lines.map((line, index) => ({ line, column: entry.markColumns?.[index] }))
    : [{ line: entry.line, column: entry.markColumn }];
}

/**
 * The message of an entry that stands for several matches.
 *
 * @param {string} message What the rule says about one match.
 * @param {number} [count] How many matches the entry stands for.
 * @returns {string} The message, with the count when it stands for more than one match.
 */
export function withMatchCount(message, count = 1) {
  return count > 1 ? `${message} This part has ${count} matches.` : message;
}

/**
 * A collapsed entry cut down to some of its places.
 *
 * @param {import('../types.mjs').ReportInput} entry An entry with `lines`.
 * @param {number[]} kept Indexes in `lines` of the places that stay, at least one.
 * @returns {import('../types.mjs').ReportInput} The entry for those places: a plain one when one is left.
 */
export function withSpots(entry, kept) {
  const { lines, markColumns, markColumn, suggestions, ...rest } = entry;
  const left = kept.map(index => lines[index]);
  const columns = kept.map(index => markColumns?.[index]);
  const several = left.length > 1;

  return {
    ...rest,
    line: left[0],
    message: withMatchCount(entry.spotMessage ?? entry.message, left.length),
    ...(several ? { lines: left, markColumns: columns } : { markColumn: columns[0] }),
    ...(suggestions ? { suggestions: suggestions.filter(item => left.includes(item.line)) } : {}),
  };
}
