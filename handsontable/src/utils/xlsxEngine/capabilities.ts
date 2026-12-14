import { warn } from '../../helpers/console';

/**
 * The engines the xlsx code paths know how to drive. ExcelJS is injected through `engines`; `native`
 * is the built-in engine used when nothing is injected.
 */
export type XlsxEngineKind = 'exceljs' | 'native';

/**
 * The name each engine goes by in a message. The guides call the built-in engine "built-in", so a
 * console warning or an error says the same, not the internal `native` kind.
 */
export const ENGINE_DISPLAY_NAMES: Record<XlsxEngineKind, string> = {
  exceljs: 'ExcelJS',
  native: 'built-in',
};

/**
 * What an engine can honor when writing or recover when reading.
 */
export interface XlsxEngineCapabilities {
  styles: boolean;
  conditionalFormatting: boolean;
  dataValidation: boolean;
  perCellProtection: boolean;
  comments: boolean;
  freezePanes: boolean;
  rtl: boolean;
  compressionLevel: boolean;
  readFormats: string[];
}

/**
 * Static capability table, one row per engine kind.
 */
export const CAPABILITIES: Record<XlsxEngineKind, XlsxEngineCapabilities> = {
  exceljs: {
    styles: true,
    conditionalFormatting: true,
    dataValidation: true,
    perCellProtection: true,
    comments: true,
    freezePanes: true,
    rtl: true,
    compressionLevel: true,
    readFormats: ['xlsx'],
  },
  native: {
    styles: true,
    conditionalFormatting: true,
    dataValidation: true,
    perCellProtection: true,
    comments: true,
    freezePanes: true,
    rtl: true,
    // The Web CompressionStream has no level parameter: `false` stores, anything else deflates.
    compressionLevel: false,
    readFormats: ['xlsx'],
  },
};

/**
 * The feature names a dropped-feature report may carry, declared once because both adapters and
 * `importFile` raise them and they are public output: they land on `ImportResult.dropped` and in
 * the console warning, and the guides' dropped-features tables document them one for one. A typo
 * at one of those sites would otherwise produce a different result key for the same condition,
 * with nothing to catch it — so every site names a member of this object rather than a literal.
 */
export const DROPPED_FEATURES = {
  // Raised by both adapters. `merge:overlap` is raised on export only, by both writers. The other
  // six are raised on import only, by both readers: from the native reader's `DROPPED_ON_OPEN` and
  // from the ExcelJS adapter's own scan of the same parts.
  autoFilter: 'autoFilter',
  hyperlink: 'hyperlink',
  images: 'images',
  mergeOverlap: 'merge:overlap',
  richText: 'richText',
  sheetProtectionPassword: 'sheetProtection:password',
  tables: 'tables',
  // Raised by the native reader only: a `<sheet>` whose relationship is not a worksheet. The
  // model holds worksheets and nothing else, so the sheet is skipped and the others keep their
  // order — refusing the whole workbook over one chart tab is what this replaced. `macroSheets`
  // also covers a legacy module sheet, which Excel writes as `<sheet r:id="">` with no part.
  chartSheets: 'chartSheets',
  dialogSheets: 'dialogSheets',
  macroSheets: 'macroSheets',
  // Raised by the native reader only: the package holds a VBA project (an `.xlsm` or `.xltm`). The
  // part is binary and is never opened; the worksheets read as they would without it.
  vbaProject: 'vbaProject',
  // Raised by the native reader only: an `<f>` longer than `MAX_FORMULA_LENGTH`. The formula is
  // dropped and the cell keeps its cached value; the rest of the workbook reads as usual.
  formulaTooLong: 'formula:tooLong',
  // Raised by the native reader only: the workbook defines more names than `MAX_DEFINED_NAMES`
  // (`parts/package.ts`). The names past the cap are left out, so a formula using one is not
  // recognized as using a defined name.
  definedNamesTruncated: 'definedNames:truncated',
  // Raised by the native reader only: a `t="d"` cell whose value is not an ISO 8601 date or
  // date-time with a `T`. Any other spelling would be read in the browser's time zone, so the
  // cell imports empty instead.
  cellValueDate: 'cellValue:date',
  // Raised by the native reader only: a `t="s"` cell whose shared-string index resolves to nothing
  // (past the end of the table, no table at all, a table cut short). The cell imports empty.
  cellValueSharedString: 'cellValue:sharedString',
  // Raised by the native reader only: an error cell whose value metadata resolves to a rich value it
  // does not read - a linked data type (Stocks, Geography) or an error type it has no code for. The
  // cell imports the `#VALUE!` the file caches for it.
  cellValueRichValue: 'cellValue:richValue',
  // Raised by the native reader only: an Excel what-if data table (`<f t="dataTable"/>`). Its cells
  // keep their cached values; the table definition is lost, so nothing recalculates.
  formulaDataTable: 'formula:dataTable',
  // Raised by both readers, once per read: an Excel 365 threaded comment. Its legacy note is read
  // without the fixed notice in front of the thread (`threadedComments.ts`), so the comment and its
  // replies import as text; the authors, timestamps, and resolved state of the thread are dropped.
  threadedComments: 'threadedComments',
  // Raised by the ExcelJS adapter only: ExcelJS 4.4 reads a note's text from its `<r>` runs alone,
  // so a note stored as a plain `<text><t>` (no run) loads with no text. The comment is skipped
  // rather than imported empty; the native engine reads such a note.
  commentUnreadable: 'comment:unreadable',
  // Raised by the ExcelJS writer only: it cannot write the `cm` attribute and the metadata part a
  // dynamic array needs, so the formula is written as a legacy array formula. Raised for a
  // multi-cell spill only: a one-cell legacy array computes the same value, so nothing is lost.
  dynamicArrays: 'dynamicArrays',
  // Raised by both adapters, `importFile` and `exportFile`: a defined name a reader, a writer or the
  // Formulas engine cannot take.
  definedNamesUnsupported: 'definedNames:unsupported',
  // Raised on export: a spill range crosses an excluded row or column, so the array is written
  // as plain formulas.
  formulaArrayExcluded: 'formula:arrayExcluded',
  // Raised by the native writer only: ExcelJS honors a compression level.
  compressionLevel: 'compressionLevel',
  // Raised by BOTH writers: a conditional-formatting entry that is not a rule object with a string
  // `type`, an `expression` rule with no `formulae`, or a `timePeriod` rule the writer cannot build
  // a formula for. Each engine skips the rule and reports it.
  conditionalFormattingInvalid: 'conditionalFormatting:invalid',
  conditionalFormattingExpression: 'conditionalFormatting:expression',
  conditionalFormattingTimePeriod: 'conditionalFormatting:timePeriod',
  // Raised by BOTH writers: a value past what Excel itself stores is written at Excel's maximum
  // (`writeLimits.ts`) instead of as written. A longer string or a wider column used to reach the
  // file anyway: Excel truncated or repaired it, and the native reader DISCARDED the width.
  cellTextTruncated: 'cellText:truncated',
  columnWidthClamped: 'columnWidth:clamped',
  rowHeightClamped: 'rowHeight:clamped',
  // Raised by `importFile`, above whatever the engine already reported.
  cellStyles: 'cellStyles',
  cellStylesBorders: 'cellStyles:borders',
  comments: 'comments',
  conditionalFormattingUnparsedRef: 'conditionalFormatting:unparsedRef',
  dataValidationUnresolvedList: 'dataValidation:unresolvedList',
  formulaOutOfRange: 'formula:outOfRange',
  formulaOtherSheet: 'formula:otherSheet',
  // Raised by `importFile` (a formula over a name the engine cannot take imports its cached value)
  // AND by `exportFile` (a formula over a name the file does not hold is written as its value).
  formulaDefinedName: 'formula:definedName',
  // A formula imported as a value (no live formulas) whose file carries no cached `<v>`: the cell
  // imports empty, and the formula is only in `result.formulas`.
  formulaNoCachedValue: 'formula:noCachedValue',
  // An array formula HyperFormula cannot evaluate the way Excel did: it cannot spill where the
  // file's `ref` says it does (`#SPILL!`, a `FILTER` it sizes by its input), or it shows an error
  // Excel did not cache (`#VALUE!` for a lone range `=A1:A3`, a range name, `INDEX(A1:A3,0)`). The
  // master and the cells it covers import their cached values, and the formula is only in
  // `result.formulas`.
  formulaArraySpill: 'formula:arraySpill',
  // A formula using Excel's spill operator (`B1#`, stored as `_xlfn.ANCHORARRAY(B1)`) or implicit
  // intersection (`@A1:A3`, stored as `_xlfn.SINGLE(A1:A3)`), which HyperFormula lacks: it imports
  // its cached value, and the formula is only in `result.formulas`.
  formulaSpillReference: 'formula:spillReference',
  // A note on a cell of the promoted header band: a column header cannot hold one.
  commentHeader: 'comment:header',
  layoutDirection: 'layoutDirection',
  // Raised by `importFile` when the result carries the layout and the plugin that applies it is not
  // registered (a bundle that registers modules one by one): the setting is written, nothing reads it.
  mergeCells: 'mergeCells',
  hiddenRows: 'hiddenRows',
  hiddenColumns: 'hiddenColumns',
} as const;

/**
 * A name `record()` accepts: one of the declared names and nothing else. The three families whose
 * tail is the file's own value are NOT part of it — they go through `recordUnsupported()`, which
 * builds the name from a declared group, so a hand-written `conditionalFormatting:unparsedRefs`
 * cannot type-check its way into the result the way a `` `conditionalFormatting:${string}` ``
 * member of this union let it.
 */
export type DroppedFeatureName = typeof DROPPED_FEATURES[keyof typeof DROPPED_FEATURES];

/**
 * The feature groups whose dropped name ends in a value read from the file rather than in a name
 * this module declares: an unsupported validation type, an unsupported conditional-formatting rule
 * kind, and a number format with no `Intl.NumberFormat` equivalent. The tail is genuinely
 * data-driven — it is whatever the workbook wrote — so it cannot be enumerated here, and the group
 * in front of it is what stays checked. `cellType` is the exception whose tail is not file text: it
 * is an inferred cell type the cell type registry does not hold (`importFile`), a bounded set that
 * goes through the same door so the name is built in one place.
 */
export type DroppedFeatureGroup = 'cellType' | 'conditionalFormatting' | 'dataValidation' | 'numFmt';

/**
 * How many characters of a file-controlled value a dropped-feature name may carry. The value is a
 * raw attribute the workbook wrote, so one `<cfRule type="…10 MB of text…"/>` otherwise put ten
 * megabytes into the map key, into `ImportResult.dropped` and into a console warning.
 */
const MAX_UNSUPPORTED_VALUE_LENGTH = 64;

/**
 * How many DISTINCT file-driven names one read may record. N rules carrying N different types
 * otherwise produced N map entries and N segments of one warning string; everything past the cap
 * lands in the group's `other` bucket, which still counts every occurrence.
 */
const MAX_UNSUPPORTED_NAMES = 32;

/**
 * The value a file-driven name carries once the cap on distinct names is reached.
 */
const OTHER_UNSUPPORTED_VALUE = 'other';

/**
 * The prefix of a dropped-feature name that records a license capability token the license does
 * not unlock, such as `license:xlsx:styles`.
 */
const LICENSE_PREFIX = 'license:';

/**
 * Whether a UTF-16 code unit is a control character a dropped-feature name must not carry: C0, DEL,
 * C1, or a bidi embedding, override or isolate control.
 */
function isUnsafeCodeUnit(code: number): boolean {
  return code < 0x20
    || (code >= 0x7F && code <= 0x9F)
    || (code >= 0x202A && code <= 0x202E)
    || (code >= 0x2066 && code <= 0x2069);
}

/**
 * Trims a file-controlled value to what a dropped-feature name may carry: at most
 * `MAX_UNSUPPORTED_VALUE_LENGTH` characters, with every C0, DEL and C1 control character and every
 * bidi formatting control (U+202A–U+202E, U+2066–U+2069) replaced, so neither the public result nor
 * the console warning can be steered by the workbook's own text. A right-to-left override would
 * otherwise reverse the rest of the name in a bidi-aware console.
 *
 * The cut is made on a CODE POINT boundary, not on a code unit. Slicing code units puts a lone
 * surrogate into `ImportResult.dropped` and into the console warning whenever an astral character
 * straddles the cut \u2014 the same unpaired code unit the tokenizer refuses to produce from a numeric
 * character reference, arriving through the one door the file's own text still comes in by. The
 * control-character sweep below cannot catch it either, because a surrogate is neither C0 nor C1.
 */
function boundUnsupportedValue(value: string): string {
  const codePoints = Array.from(value);
  const clipped = codePoints.length > MAX_UNSUPPORTED_VALUE_LENGTH
    ? `${codePoints.slice(0, MAX_UNSUPPORTED_VALUE_LENGTH - 1).join('')}\u2026`
    : value;
  let safe = '';

  for (let index = 0; index < clipped.length; index++) {
    const code = clipped.charCodeAt(index);

    safe += isUnsafeCodeUnit(code) ? '\uFFFD' : clipped.charAt(index);
  }

  return safe;
}

/**
 * Collects the features an adapter was asked for but could not honor, and reports them once.
 */
export class DroppedFeatures {
  /**
   * Feature name → how many times it was requested.
   */
  #counts = new Map<string, number>();

  /**
   * How many DISTINCT file-driven names were recorded. Counted apart from `#counts.size` so the
   * names this module declares never eat into the budget the file's own values are given.
   */
  #unsupportedNames = 0;

  /**
   * The distinct file-driven names recorded through `recordUnsupported`, so `merge()` can charge
   * them against the budget the way they were charged here.
   */
  #fileDrivenNames = new Set<string>();

  /**
   * Records one dropped occurrence of a feature.
   */
  record(feature: DroppedFeatureName): void {
    this.#counts.set(feature, (this.#counts.get(feature) ?? 0) + 1);
  }

  /**
   * Records one dropped occurrence of a feature named `<group>:<value>`, where the value is read
   * from the file. The group is checked, the value is not — which is the whole reason this is a
   * separate entry point rather than a wider `record()` parameter.
   *
   * Both halves of "not checked" are bounded here, because this is the one door the file's own text
   * comes through and everything else this engine reads from a file already has a cap. The value is
   * trimmed and its control characters replaced, and once `MAX_UNSUPPORTED_NAMES` distinct names
   * have been recorded the rest of them count into `<group>:other` instead of adding a key. Nothing
   * is lost that a caller can act on: the count still rises, and the guides document the bucket.
   */
  recordUnsupported(group: DroppedFeatureGroup, value: string): void {
    const bounded = `${group}:${boundUnsupportedValue(value)}`;
    const isNew = !this.#counts.has(bounded);

    if (isNew && this.#unsupportedNames >= MAX_UNSUPPORTED_NAMES) {
      const bucket = `${group}:${OTHER_UNSUPPORTED_VALUE}`;

      this.#counts.set(bucket, (this.#counts.get(bucket) ?? 0) + 1);

      return;
    }

    if (isNew) {
      this.#unsupportedNames += 1;
      this.#fileDrivenNames.add(bounded);
    }

    this.#counts.set(bounded, (this.#counts.get(bounded) ?? 0) + 1);
  }

  /**
   * Records a feature the license does not unlock, as `license:<token>`. The token comes from the
   * license capability dictionary, never from the file, so it is neither bounded nor counted
   * against the budget the file-driven names share.
   */
  recordLicense(token: string): void {
    const name = `${LICENSE_PREFIX}${token}`;

    this.#counts.set(name, (this.#counts.get(name) ?? 0) + 1);
  }

  /**
   * Returns a new collector that starts with this one's names, counts and budget, so one read can
   * be mapped into several sheets, each with a report of its own.
   *
   * @returns {DroppedFeatures}
   */
  copy(): DroppedFeatures {
    const copied = new DroppedFeatures();

    copied.#counts = new Map(this.#counts);
    copied.#unsupportedNames = this.#unsupportedNames;
    copied.#fileDrivenNames = new Set(this.#fileDrivenNames);

    return copied;
  }

  /**
   * Adds the names and counts of another collector to this one, so a call that maps several sheets
   * warns once for all of them. A file-driven name this collector does not hold yet takes a place in
   * its budget like a name recorded here, and counts into `<group>:other` once the budget is spent.
   *
   * @param {DroppedFeatures} other The collector to add.
   */
  merge(other: DroppedFeatures): void {
    other.#counts.forEach((count, name) => {
      const isNewFileDriven = other.#fileDrivenNames.has(name) && !this.#counts.has(name);

      if (isNewFileDriven && this.#unsupportedNames >= MAX_UNSUPPORTED_NAMES) {
        const bucket = `${name.slice(0, name.indexOf(':'))}:${OTHER_UNSUPPORTED_VALUE}`;

        this.#counts.set(bucket, (this.#counts.get(bucket) ?? 0) + count);

        return;
      }

      if (isNewFileDriven) {
        this.#unsupportedNames += 1;
        this.#fileDrivenNames.add(name);
      }

      this.#counts.set(name, (this.#counts.get(name) ?? 0) + count);
    });
  }

  /**
   * The tokens recorded through `recordLicense`, in recorded order, without the `license:` prefix.
   */
  licenseTokens(): string[] {
    return this.list()
      .filter(name => name.startsWith(LICENSE_PREFIX))
      .map(name => name.slice(LICENSE_PREFIX.length));
  }

  /**
   * How many times a feature was dropped.
   */
  count(feature: string): number {
    return this.#counts.get(feature) ?? 0;
  }

  /**
   * The distinct dropped features, in first-seen order.
   */
  list(): string[] {
    return Array.from(this.#counts.keys());
  }

  /**
   * Emits one warning naming the engine and every dropped feature. Silent when nothing was dropped.
   * The `license:<token>` entries are left out: the plugin's own missing-token warning already
   * names them, and the engine did not drop them.
   */
  warn(kind: XlsxEngineKind): void {
    const features = this.list().filter(name => !name.startsWith(LICENSE_PREFIX));

    if (features.length === 0) {
      return;
    }

    warn(
      `The ${ENGINE_DISPLAY_NAMES[kind]} xlsx engine dropped features it cannot write or read: ` +
      `${features.join(', ')}.`
    );
  }
}
