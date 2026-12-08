import { fieldLabel, fieldReader } from './dateGroups';
import { BLANK, toLabelKey, type LabelKey } from './labels';
import { BLANK_LABEL, type FieldDescriptor, type SourceRow } from './types';

/**
 * One step of a row or column path: a field and its grouping key (`BLANK` for `(blank)`).
 */
export interface PathStep {
  field: string;
  key: LabelKey;
}

interface KeyReader {
  read: (row: SourceRow) => LabelKey;
  field: FieldDescriptor | undefined;
}

/**
 * Reads a field's grouping key from a row (through the field's descriptor, so a grouped date gives its
 * unit key).
 */
function keyReader(fields: readonly FieldDescriptor[], key: string): KeyReader {
  const field = fields.find(f => f.key === key);
  const read = fieldReader(field, key);

  return { read: row => toLabelKey(read(row)), field };
}

/**
 * Returns the indexes into `rows` of the rows whose values group under every step of both paths,
 * compared the way the engine groups them: a row step by key (`BLANK` matches `null`, `undefined`, and
 * `''`; a number and a numeric string differ), a column step by display label, as the column layout
 * groups column values (`2023` matches `'2023'`, `BLANK` the text `(blank)`). A grouped date field in
 * `fields` reads its unit, so `2023 › Qtr1` matches January to March 2023. Empty paths match every
 * row.
 */
export function matchSourceRows(
  rows: SourceRow[],
  rowPath: PathStep[],
  columnPath: PathStep[],
  fields: readonly FieldDescriptor[] = [],
): number[] {
  const rowSteps = rowPath.map(step => ({ ...keyReader(fields, step.field), key: step.key }));
  const columnSteps = columnPath.map((step) => {
    const reader = keyReader(fields, step.field);

    return { ...reader, label: fieldLabel(reader.field, step.key) };
  });
  const result: number[] = [];

  rows.forEach((row, index) => {
    if (rowSteps.every(step => step.read(row) === step.key)
      && columnSteps.every(step => fieldLabel(step.field, step.read(row)) === step.label)) {
      result.push(index);
    }
  });

  return result;
}

/**
 * Turns the column-value labels of a `ColumnKey` (outermost first) back into grouping keys, taking each
 * key from the first row that matches the outer levels' labels, so numbers stay numbers. A label no row
 * has is kept as a string (`(blank)` becomes `BLANK`). `matchSourceRows` compares column steps by
 * label, so a label held by several keys (`2023` and `'2023'`) still matches the rows of all of them.
 */
export function resolveColumnPath(
  rows: SourceRow[],
  columnFields: string[],
  labels: string[],
  fields: readonly FieldDescriptor[] = [],
): PathStep[] {
  const path: PathStep[] = [];
  let candidates = rows;

  labels.forEach((label, depth) => {
    const key = columnFields[depth] as string;
    const { read, field } = keyReader(fields, key);
    const next = candidates.filter(row => fieldLabel(field, read(row)) === label);
    const first = next[0];

    const fallback = label === BLANK_LABEL ? BLANK : label;

    path.push({ field: key, key: first ? read(first) : fallback });
    candidates = next;
  });

  return path;
}
