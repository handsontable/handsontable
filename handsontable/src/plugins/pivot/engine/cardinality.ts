import { throwWithCause } from '../../../helpers/errors';
import { fieldLabel, fieldReader } from './dateGroups';
import { toLabelKey } from './labels';
import type { FieldDescriptor, SourceRow } from './types';

/**
 * Column values group by display label (`columnLayout.ts`), so the levels are keyed by label.
 */
type Level = Map<string, Level | Set<string>>;

type Labeler = (row: SourceRow) => string;

/**
 * Creates a function that reads a row's display label for the given field key.
 */
function labelerOf(key: string, fields: readonly FieldDescriptor[]): Labeler {
  const field = fields.find(f => f.key === key);
  const read = fieldReader(field, key);

  return row => fieldLabel(field, toLabelKey(read(row)));
}

/**
 * Returns the Set of innermost keys under one combination of the outer fields' keys, creating the path.
 */
function leavesOf(root: Level, row: SourceRow, outer: Labeler[]): Set<string> {
  let level = root;

  for (let depth = 0; depth < outer.length; depth += 1) {
    const key = (outer[depth] as Labeler)(row);
    const isLast = depth === outer.length - 1;
    let next = level.get(key);

    if (!next) {
      next = isLast ? new Set<string>() : new Map();
      level.set(key, next);
    }

    if (isLast) {
      return next as Set<string>;
    }

    level = next as Level;
  }

  throwWithCause('[pivot] leavesOf needs at least one outer field.');
}

/**
 * Counts the leaf column groups `fields` produce: the distinct combinations of their display labels
 * that occur in `rows` (`2023` and `'2023'` count once; empty values and the text `(blank)` too). Keys nest as Maps of the outer
 * fields with a Set of the innermost keys. Stops reading rows and returns `limit + 1` once the count
 * exceeds `limit`. A grouped date field among `descriptors` counts its unit labels.
 */
export function countColumnGroups(
  rows: SourceRow[], fields: string[], limit: number, descriptors: readonly FieldDescriptor[] = []
): number {
  if (fields.length === 0) {
    return 0;
  }

  const labelers = fields.map(key => labelerOf(key, descriptors));
  const outer = labelers.slice(0, -1);
  const inner = labelers[labelers.length - 1] as Labeler;
  const root: Level = new Map();
  const flat = new Set<string>();
  let count = 0;

  for (const row of rows) {
    const leaves = outer.length === 0 ? flat : leavesOf(root, row, outer);
    const key = inner(row);

    if (!leaves.has(key)) {
      leaves.add(key);
      count += 1;

      if (count > limit) {
        return limit + 1;
      }
    }
  }

  return count;
}
