import { SHOW_AS_LABELS, SHOW_AS_TYPES, type PivotPreview } from '../../engine';
import { ASIDE_COLUMNS, cutHeaders, renderAsideHint, renderAsideTable } from './asideTable';
import { SHARE_TYPES, type HowName, type WizardWords } from './words';

/**
 * The small preview shows at most this many body rows and data columns.
 */
export const SMALL_ROWS = 5;
export const SMALL_COLUMNS = ASIDE_COLUMNS;
const COMPACT = new Intl.NumberFormat('en-US', { notation: 'compact', maximumFractionDigits: 1 });
const FORMATTED_NUMBER = /^-?[\d,]+(\.\d+)?$/;

/**
 * Shortens a formatted number for the small preview ("2,442,626.18" → "2.4M", "10.82" → "10.8"), so a
 * few columns fit next to the choices. Anything else (labels, blanks) is returned as is.
 */
export function compactNumber(text: string): string {
  if (!FORMATTED_NUMBER.test(text)) {
    return text;
  }

  return COMPACT.format(Number(text.replace(/,/g, '')));
}

/**
 * A preview cut to a few rows and data columns; `moreRows` / `moreColumns` tell where it was cut.
 */
export interface SmallPreview extends PivotPreview {
  moreRows: boolean;
  moreColumns: boolean;
}

// The engine's header words ("Sum of Revenue", "Min of Units") and the wizard's everyday words for them.
const ENGINE_VALUE = /^(Sum|Average|Count|Distinct Count|Median|Min|Max) of (.+)$/;
const EVERYDAY: Record<string, HowName> = { Sum: 'total', Average: 'average', Min: 'smallest', Max: 'largest' };
// The engine's date value labels are everyday words already ("Latest Order date", "Number of days in …").
const ENGINE_DATE_VALUE = /^(Latest|Earliest|Number of days in) ./;
const EVERYDAY_OF: Record<string, HowName> = {
  Count: 'count', 'Distinct Count': 'uniqueCount', Median: 'middleValue',
};
const ENGINE_RECORDS = 'Count of records';

/**
 * Turns an engine header label into everyday words: "Sum of Revenue" → "Total Revenue", "Min of Units"
 * → "Smallest Units", "Distinct Count of Product" → "Unique count of Product", "Median of Revenue" →
 * "Middle value of Revenue", "Count of Category" stays, "Count of records" → "Number of orders". Date
 * values ("Latest Order date", "Earliest Order date", "Number of days in Order date") stay. A share the
 * wizard offers gets its words: "(% of Grand Total)" → "(share of the total)". Other labels (field
 * values, "Grand total", "StdDev of Revenue", another "Show values as") are kept.
 */
export function everydayHeader(label: string, words: WizardWords): string {
  const [base = label, suffix] = splitSuffix(label);
  const share = SHARE_TYPES.find(type => SHOW_AS_LABELS[type] === suffix);
  const shown = (value: string): string => {
    if (suffix === undefined) {
      return value;
    }

    return words.valueShownAs(value, share === undefined ? suffix : words.share(share));
  };

  if (base === ENGINE_RECORDS) {
    return shown(words.orders);
  }

  if (ENGINE_DATE_VALUE.test(base)) {
    return shown(base);
  }

  const match = ENGINE_VALUE.exec(base);

  if (!match) {
    return label;
  }

  const [, aggregation = '', field = ''] = match;
  const of = EVERYDAY_OF[aggregation];

  if (of !== undefined) {
    return shown(words.valueOf(words.howName(of), field));
  }

  return shown(words.valueDirect(words.howName(EVERYDAY[aggregation] as HowName), field));
}

/**
 * Splits "Sum of Revenue (% of Grand Total)" into the value and its "Show values as" label.
 *
 * @param {string} label The engine's value label.
 * @returns {string[]}
 */
function splitSuffix(label: string): [string, string?] {
  for (const type of SHOW_AS_TYPES) {
    const suffix = ` (${SHOW_AS_LABELS[type]})`;

    if (label.endsWith(suffix)) {
      return [label.slice(0, -suffix.length), SHOW_AS_LABELS[type]];
    }
  }

  return [label];
}

/**
 * Returns the number of columns of a preview, the row label column included.
 *
 * @param {PivotPreview} preview The preview.
 * @returns {number}
 */
function widthOf(preview: PivotPreview): number {
  return preview.rows[0]?.cells.length ?? (preview.headers[0] ?? []).reduce((sum, cell) => sum + cell.colspan, 0);
}

/**
 * Cuts a preview to the row label column plus `maxColumns` data columns and `maxRows` body rows, with
 * the pivot grid's header levels (title row, item rows, value names) cut by position (`cutHeaders`) and
 * put in everyday words (`everydayHeader`); the corner is one empty cell. Columns past the cut are left
 * out without a marker; a "…" row says rows were cut.
 */
export function cutPreview(
  preview: PivotPreview, words: WizardWords, maxRows = SMALL_ROWS, maxColumns = SMALL_COLUMNS,
): SmallPreview {
  const keep = 1 + maxColumns;
  const moreColumns = widthOf(preview) > keep;
  const headers = cutHeaders(preview.headers, keep)
    .map(level => level.map(cell => ({ ...cell, label: everydayHeader(cell.label, words) })));
  const rows = preview.rows.slice(0, maxRows).map(row => ({
    ...row,
    cells: row.cells.slice(0, keep).map((cell, i) => (i === 0 ? cell : compactNumber(cell))),
  }));

  return { headers, rows, totalRows: preview.totalRows, moreRows: preview.totalRows > rows.length, moreColumns };
}

/**
 * Renders a small preview into `root` as the aside's table (the sketch's look, with numbers), with a "…"
 * row when rows were cut. `null` renders `hint` instead. No sentence above it: the table's own headers
 * say what it shows.
 */
export function renderSmallPreview(root: HTMLElement, preview: SmallPreview | null, hint: string): void {
  if (!preview) {
    renderAsideHint(root, hint);

    return;
  }

  renderAsideTable(root, {
    className: 'ht-pivot-wizard__small-preview',
    headers: preview.headers,
    rows: preview.rows,
    moreRows: preview.moreRows,
  });
}
