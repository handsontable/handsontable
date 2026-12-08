import type { HotInstance } from '../../../core/types';
import type { DateDisplay, FieldDescriptor } from '../engine';
import { fieldColumn } from './fieldColumn';

/**
 * Reads how the raw grid shows each date field, through the public API: the column of the field's
 * data prop (`propToCol`), its column meta (`getColumnMeta`, which inherits the grid's `locale`), and
 * there an Intl date type (`intl-date` or `date`) with an object or default `dateFormat`. A field
 * without such a column is left out, so its Latest/Earliest cells keep the stored string. A string
 * `dateFormat` is left out too: HotInstance shows the stored string for it.
 */
export function readDateDisplays(raw: HotInstance, fields: FieldDescriptor[]): Map<string, DateDisplay> {
  const displays = new Map<string, DateDisplay>();

  for (const field of fields) {
    if (field.kind !== 'date') {
      continue;
    }

    const visual = fieldColumn(raw, field.key);
    const physical = typeof visual === 'number' ? raw.toPhysicalColumn(visual) : null;

    if (typeof physical !== 'number' || physical < 0) {
      continue;
    }

    const meta = raw.getColumnMeta(physical) as { type?: unknown; dateFormat?: unknown; locale?: unknown };

    if (
      (meta.type !== 'intl-date' && meta.type !== 'date') ||
      (meta.dateFormat !== undefined && (typeof meta.dateFormat !== 'object' || meta.dateFormat === null))
    ) {
      continue;
    }

    displays.set(field.key, {
      type: meta.type,
      ...(meta.dateFormat ? { dateFormat: meta.dateFormat as Intl.DateTimeFormatOptions } : {}),
      ...(typeof meta.locale === 'string' ? { locale: meta.locale } : {}),
    });
  }

  return displays;
}
