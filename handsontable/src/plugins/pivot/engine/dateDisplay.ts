import { describeColumnKey } from './columnKeys';
import type { FieldDescriptor, PivotColumn, PivotResult } from './types';

/**
 * How the raw grid shows a date field: its column's cell type and the `dateFormat` and `locale` that
 * type formats with (Handsontable's Intl date cell types).
 */
export interface DateDisplay {
  type: 'intl-date' | 'date';
  dateFormat?: Intl.DateTimeFormatOptions;
  locale?: string;
}

/**
 * Handsontable's default `dateFormat` for its Intl date cell types.
 */
const DEFAULT_FORMAT: Intl.DateTimeFormatOptions = { year: 'numeric', month: '2-digit', day: '2-digit' };

/**
 * The ISO dates Handsontable's date cell types read (its `ISO_DATE_REGEX`).
 */
const ISO_DATE = /^\d{4}-(0[1-9]|1[0-2])-(0[1-9]|[12]\d|3[01])$/;

/**
 * Formats a stored date the way Handsontable's date cell types do: an ISO date (`2024-12-27`) read as a
 * local date and written with `Intl.DateTimeFormat(locale, dateFormat)`. Anything else comes back as
 * the stored string.
 */
export function formatDateValue(value: string, display: DateDisplay): string {
  if (!ISO_DATE.test(value)) {
    return value;
  }

  const [year, month, day] = value.split('-').map(Number) as [number, number, number];

  return new Intl.DateTimeFormat(display.locale, display.dateFormat ?? DEFAULT_FORMAT).format(
    new Date(year, month - 1, day)
  );
}

/**
 * Returns `result` with each date value column (Latest or Earliest of a date field, without "Show
 * values as") typed like its field's raw column, from `displays` (by field key), so the pivot grid and
 * the preview show the date as the raw grid does. The cells keep the stored date, so sorting and
 * drill-through are unchanged. A field missing from `displays` keeps the stored string (a `text`
 * column). Returns `result` itself when nothing changes.
 */
export function applyDateDisplays(
  result: PivotResult, fields: FieldDescriptor[], displays: ReadonlyMap<string, DateDisplay>
): PivotResult {
  if (displays.size === 0) {
    return result;
  }

  let columns: PivotColumn[] | null = null;

  result.columns.forEach((column, index) => {
    // Date value columns are the only `text` columns besides "Row labels".
    if (index === 0 || column.type !== 'text') {
      return;
    }

    const value = describeColumnKey(result.columnKeys[index] as string, fields)?.value;
    const display = value && (value.aggregation === 'min' || value.aggregation === 'max') && value.showAs === undefined
      ? displays.get(value.field)
      : undefined;

    if (display && fields.find(f => f.key === value?.field)?.kind === 'date') {
      columns ??= [...result.columns];
      columns[index] = {
        data: column.data,
        type: display.type,
        ...(display.dateFormat ? { dateFormat: display.dateFormat } : {}),
        ...(display.locale ? { locale: display.locale } : {}),
      };
    }
  });

  return columns ? { ...result, columns } : result;
}
