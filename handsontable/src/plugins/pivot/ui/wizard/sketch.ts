import { valueLabels, type FieldDescriptor, type PivotConfig } from '../../engine';
import { fieldLabel } from '../common/labels';
import { ASIDE_COLUMNS, cutHeaders, renderAsideHint, renderAsideTable, type AsideHeaderCell } from './asideTable';
import { everydayHeader } from './smallPreview';
import type { WizardWords } from './words';

/**
 * Reads a field's first distinct values (`controller.getFieldValues`).
 */
export type ValuesOf = (field: string, limit: number) => { values: string[]; total: number };

/**
 * Reads the real row label tree of `rows` (depth first, with levels), so nested labels match their parents.
 */
export type RowTree = (rows: string[]) => { label: string; level: number }[];

/**
 * A sketch of the summary's shape, with the pivot grid's header levels (the corner cell first, empty):
 * the title row ("Year", "Year › Quarter"), one item row per field across the top, and, with two or
 * more numbers, their names under each item, cut like the small preview to `ASIDE_COLUMNS` data
 * columns. Then the row labels with their level, and the number of empty value cells per row.
 */
export interface Sketch {
  header: AsideHeaderCell[][];
  rows: { label: string; level: number }[];
  width: number;
}

/**
 * Values shown per level: more when a level is alone.
 */
export const SKETCH_VALUES = 5;
const NESTED_VALUES = 2;
const MAX_ROW_LEVELS = 3;
const MAX_COLUMN_LEVELS = 2;
const MORE = '…';
// The pivot grid's title row joins nested column fields this way ("Year › Quarter").
const TITLE_JOIN = ' › ';

/**
 * Keeps the first `NESTED_VALUES` children of each shown parent (depth first) and puts a "…" where
 * more siblings were left out.
 */
function pruneTree(tree: { label: string; level: number }[]): Sketch['rows'] {
  const rows: Sketch['rows'] = [];
  const seen: number[] = [];
  const shown: boolean[] = [];

  for (const node of tree) {
    const { level } = node;

    seen.length = level + 1;
    shown.length = level + 1;
    seen[level] = (seen[level] ?? 0) + 1;

    const parentShown = level === 0 || shown[level - 1] === true;
    const count = seen[level] as number;

    shown[level] = parentShown && count <= NESTED_VALUES;

    if (shown[level]) {
      rows.push(node);
    } else if (parentShown && count === NESTED_VALUES + 1) {
      rows.push({ label: MORE, level });
    }
  }

  return rows;
}

/**
 * Builds the sketch of a draft from its fields' real values (at most 5 per level, then "…"). Nested
 * levels are indented under their parents; with `rowTree` they show the parents' real children (2 each),
 * else the field's first values. `fields` names the title row and the numbers. Null when nothing is down
 * the side or across the top.
 */
export function buildSketch(
  config: PivotConfig, valuesOf: ValuesOf, fields: readonly FieldDescriptor[], words: WizardWords, rowTree?: RowTree,
): Sketch | null {
  if (config.rows.length === 0 && config.columns.length === 0) {
    return null;
  }

  const cache = new Map<string, { values: string[]; total: number }>();
  const read = (field: string) => {
    let entry = cache.get(field);

    if (!entry) {
      entry = valuesOf(field, SKETCH_VALUES);
      cache.set(field, entry);
    }

    return entry;
  };
  const take = (field: string, alone: boolean) => {
    const { values, total } = read(field);
    const shown = values.slice(0, alone ? SKETCH_VALUES : NESTED_VALUES);

    return { shown, more: total > shown.length };
  };

  const rows: Sketch['rows'] = [];
  const rowFields = config.rows.slice(0, MAX_ROW_LEVELS);
  const walk = (level: number) => {
    const { shown, more } = take(rowFields[level] as string, rowFields.length === 1);

    for (const label of shown) {
      rows.push({ label, level });

      if (level + 1 < rowFields.length) {
        walk(level + 1);
      }
    }

    if (more) {
      rows.push({ label: MORE, level });
    }
  };

  if (rowFields.length > 1 && rowTree) {
    rows.push(...pruneTree(rowTree(rowFields)));
  } else if (rowFields.length > 0) {
    walk(0);
  } else {
    rows.push({ label: words.total, level: 0 });
  }

  const columnFields = config.columns.slice(0, MAX_COLUMN_LEVELS);

  if (columnFields.length === 0) {
    return { header: [], rows, width: 1 };
  }

  // No "…" column: like the small preview, the columns past the cap are left out without a marker.
  const levels = columnFields.map((field, depth) => take(field, depth === 0 && columnFields.length === 1).shown);
  // The numbers' names (in everyday words, as the small preview says them) show only with two or more.
  const valueNames = config.values.length > 1
    ? valueLabels(config.values, [...fields]).map(label => everydayHeader(label, words))
    : [];
  const leafSpan = Math.max(valueNames.length, 1);
  const last = levels.length - 1;
  const spanOf = (depth: number): number => (
    depth === last ? leafSpan : (levels[depth + 1] as string[]).length * spanOf(depth + 1)
  );
  const fullWidth = (levels[0] as string[]).length * spanOf(0);
  const full: AsideHeaderCell[][] = [[
    { label: '', colspan: 1, rowspan: levels.length + 1 + (valueNames.length > 0 ? 1 : 0) },
    { label: columnFields.map(field => fieldLabel(field, [...fields])).join(TITLE_JOIN), colspan: fullWidth },
  ]];
  let parents = 1;

  levels.forEach((labels, depth) => {
    full.push(Array.from({ length: parents }, () => labels.map(label => ({ label, colspan: spanOf(depth) }))).flat());
    parents *= labels.length;
  });

  if (valueNames.length > 0) {
    full.push(Array.from({ length: parents }, () => valueNames.map(label => ({ label, colspan: 1 }))).flat());
  }

  return { header: cutHeaders(full, 1 + ASIDE_COLUMNS), rows, width: Math.min(fullWidth, ASIDE_COLUMNS) };
}

/**
 * Renders a sketch into `root` as the aside's table with empty value cells, or a hint when there is none.
 */
export function renderSketch(root: HTMLElement, sketch: Sketch | null, words: WizardWords): void {
  if (!sketch) {
    renderAsideHint(root, words.sketchHint);

    return;
  }

  const rows = sketch.rows.map(row => ({
    cells: [row.label, ...Array.from({ length: sketch.width }, () => '')],
    level: row.level,
  }));

  renderAsideTable(root, { className: 'ht-pivot-wizard__sketch', headers: sketch.header, rows });
}
