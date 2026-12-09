import { CAPABILITIES, DROPPED_FEATURES, DroppedFeatures } from '../capabilities';
import * as consoleHelpers from '../../../helpers/console';

describe('CAPABILITIES', () => {
  it('should declare ExcelJS as a full-fidelity xlsx-only engine', () => {
    expect(CAPABILITIES.exceljs).toEqual({
      styles: true,
      conditionalFormatting: true,
      dataValidation: true,
      perCellProtection: true,
      comments: true,
      freezePanes: true,
      rtl: true,
      compressionLevel: true,
      readFormats: ['xlsx'],
    });
  });

  it('should declare the native engine as full-fidelity except for the DEFLATE level', () => {
    expect(CAPABILITIES.native).toEqual({
      styles: true,
      conditionalFormatting: true,
      dataValidation: true,
      perCellProtection: true,
      comments: true,
      freezePanes: true,
      rtl: true,
      compressionLevel: false,
      readFormats: ['xlsx'],
    });
  });
});

describe('DROPPED_FEATURES', () => {
  it('should name a dropped VBA project `vbaProject`, the public key the import guide documents', () => {
    expect(DROPPED_FEATURES.vbaProject).toBe('vbaProject');
  });

  it('should name a dropped over-long formula `formula:tooLong`, the public key the import guide documents', () => {
    expect(DROPPED_FEATURES.formulaTooLong).toBe('formula:tooLong');
  });
});

describe('DROPPED_FEATURES array and defined-name keys', () => {
  it('should name the dynamic-array, unsupported-name and excluded-array features', () => {
    expect(DROPPED_FEATURES.dynamicArrays).toBe('dynamicArrays');
    expect(DROPPED_FEATURES.definedNamesUnsupported).toBe('definedNames:unsupported');
    expect(DROPPED_FEATURES.formulaArrayExcluded).toBe('formula:arrayExcluded');
  });
});

describe('DroppedFeatures', () => {
  let warnSpy;

  beforeEach(() => {
    warnSpy = jest.spyOn(consoleHelpers, 'warn').mockImplementation(() => {});
  });

  afterEach(() => {
    warnSpy.mockRestore();
  });

  it('should copy the counts and the file-driven names into an independent instance', () => {
    const dropped = new DroppedFeatures();

    dropped.record('cellStyles');
    dropped.recordUnsupported('numFmt', '0.0"x"');

    const copy = dropped.copy();

    copy.record('comments');

    expect(copy.list()).toEqual(['cellStyles', 'numFmt:0.0"x"', 'comments']);
    expect(dropped.list()).toEqual(['cellStyles', 'numFmt:0.0"x"']);
  });

  it('should add the counts of another instance when merged', () => {
    const total = new DroppedFeatures();
    const sheet = new DroppedFeatures();

    total.record('cellStyles');
    sheet.record('cellStyles');
    sheet.record('comments');
    total.merge(sheet);

    expect(total.list()).toEqual(['cellStyles', 'comments']);
    expect(total.count('cellStyles')).toBe(2);
  });

  it('should keep the bound on file-driven names across merged instances', () => {
    const total = new DroppedFeatures();

    for (let index = 0; index < 40; index += 1) {
      const sheet = new DroppedFeatures();

      sheet.recordUnsupported('numFmt', `0.${'0'.repeat(index + 1)}`);
      total.merge(sheet);
    }

    expect(total.list().filter(name => name.startsWith('numFmt:'))).toHaveLength(33);
    expect(total.count('numFmt:other')).toBe(8);
  });

  it('should not spend the bound twice on a file-driven name both instances hold', () => {
    const total = new DroppedFeatures();
    const sheet = new DroppedFeatures();

    total.recordUnsupported('numFmt', '0.0"x"');
    sheet.recordUnsupported('numFmt', '0.0"x"');
    total.merge(total.copy());
    total.merge(sheet);

    expect(total.count('numFmt:0.0"x"')).toBe(3);
    expect(total.list()).toEqual(['numFmt:0.0"x"']);
  });

  it('should count repeated features once in the list', () => {
    const dropped = new DroppedFeatures();

    dropped.record('cellStyles');
    dropped.record('cellStyles');
    dropped.record('dataValidation');

    expect(dropped.list()).toEqual(['cellStyles', 'dataValidation']);
    expect(dropped.count('cellStyles')).toBe(2);
  });

  it('should emit exactly one warning naming the engine and the features', () => {
    const dropped = new DroppedFeatures();

    dropped.record('cellStyles');
    dropped.record('conditionalFormatting');
    dropped.warn('exceljs');

    expect(warnSpy).toHaveBeenCalledTimes(1);
    expect(warnSpy.mock.calls[0][0]).toBe(
      'The ExcelJS xlsx engine dropped features it cannot write or read: cellStyles, conditionalFormatting.'
    );
  });

  it('should leave the license entries out of the engine warning', () => {
    const dropped = new DroppedFeatures();

    dropped.record('cellStyles');
    dropped.recordLicense('xlsx:comments');
    dropped.warn('native');

    expect(warnSpy).toHaveBeenCalledTimes(1);
    expect(warnSpy.mock.calls[0][0]).toBe(
      'The built-in xlsx engine dropped features it cannot write or read: cellStyles.'
    );
  });

  it('should stay silent when only license entries were recorded', () => {
    const dropped = new DroppedFeatures();

    dropped.recordLicense('xlsx:comments');
    dropped.warn('native');

    expect(warnSpy).not.toHaveBeenCalled();
  });

  it('should stay silent when nothing was dropped', () => {
    new DroppedFeatures().warn('exceljs');

    expect(warnSpy).not.toHaveBeenCalled();
  });

  it('should cut a file-driven value to 64 characters and replace its control characters', () => {
    // `value` is a raw attribute the workbook wrote, so one `<cfRule type="…10 MB…"/>` used to put
    // ten megabytes into the map key, into `ImportResult.dropped` and into the console warning.
    const dropped = new DroppedFeatures();

    dropped.recordUnsupported('numFmt', 'x'.repeat(10_000));
    dropped.recordUnsupported('dataValidation', `a\u0000b\u001fc\u007fd${'y'.repeat(200)}`);

    const [numFmt, validation] = dropped.list();

    expect(numFmt).toBe(`numFmt:${'x'.repeat(63)}\u2026`);
    expect(numFmt.length).toBe('numFmt:'.length + 64);
    expect(validation).toBe(`dataValidation:a\uFFFDb\uFFFDc\uFFFDd${'y'.repeat(56)}\u2026`);
    expect(validation.length).toBe('dataValidation:'.length + 64);
  });

  it('should cut a file-driven value on a code point boundary, never inside a surrogate pair', () => {
    // An astral character straddling the cut used to leave a lone surrogate in `dropped` and in the
    // console warning — the same unpaired code unit the tokenizer refuses to produce.
    const dropped = new DroppedFeatures();

    dropped.recordUnsupported('numFmt', `${'x'.repeat(62)}\u{1F600}${'y'.repeat(20)}`);

    const [numFmt] = dropped.list();
    const tail = numFmt.slice('numFmt:'.length);

    expect(tail).toBe(`${'x'.repeat(62)}\u{1F600}…`);
    expect(Array.from(tail).length).toBe(64);

    for (let index = 0; index < tail.length; index++) {
      const code = tail.charCodeAt(index);
      const isHighSurrogate = code >= 0xD800 && code <= 0xDBFF;
      const isLowSurrogate = code >= 0xDC00 && code <= 0xDFFF;

      if (isHighSurrogate) {
        expect(tail.charCodeAt(index + 1) >= 0xDC00 && tail.charCodeAt(index + 1) <= 0xDFFF).toBe(true);
      }

      if (isLowSurrogate) {
        expect(tail.charCodeAt(index - 1) >= 0xD800 && tail.charCodeAt(index - 1) <= 0xDBFF).toBe(true);
      }
    }
  });

  it('should stop adding distinct file-driven names at the cap and bucket the rest', () => {
    // The other unbounded direction: N rules with N distinct types produced N map entries and N
    // segments of one warning string, where every other file-driven quantity here has a cap.
    const dropped = new DroppedFeatures();

    dropped.record('cellStyles');

    for (let i = 0; i < 40; i++) {
      dropped.recordUnsupported('numFmt', `pattern-${i}`);
    }

    const names = dropped.list();

    // One declared name, 32 file-driven names, and the bucket the last eight counted into.
    expect(names.length).toBe(34);
    expect(names.filter(name => name.startsWith('numFmt:pattern-')).length).toBe(32);
    expect(dropped.count('numFmt:other')).toBe(8);
    expect(dropped.count('numFmt:pattern-39')).toBe(0);
  });

  it('should keep counting a file-driven name it already holds once the cap is reached', () => {
    const dropped = new DroppedFeatures();

    for (let i = 0; i < 40; i++) {
      dropped.recordUnsupported('numFmt', `pattern-${i}`);
    }

    dropped.recordUnsupported('numFmt', 'pattern-0');

    expect(dropped.count('numFmt:pattern-0')).toBe(2);
    expect(dropped.count('numFmt:other')).toBe(8);
  });

  it('should record a license token as `license:<token>`, apart from the file-driven cap', () => {
    const dropped = new DroppedFeatures();

    for (let i = 0; i < 40; i++) {
      dropped.recordUnsupported('numFmt', `pattern-${i}`);
    }

    dropped.recordLicense('xlsx:styles');
    dropped.recordLicense('xlsx:protection');

    expect(dropped.count('license:xlsx:styles')).toBe(1);
    expect(dropped.count('license:xlsx:protection')).toBe(1);
    // The file-driven budget was spent, and the license names still got their own keys.
    expect(dropped.count('numFmt:other')).toBe(8);
    expect(dropped.list().slice(-2)).toEqual(['license:xlsx:styles', 'license:xlsx:protection']);
  });

  it('should not let license names eat into the file-driven budget', () => {
    const dropped = new DroppedFeatures();

    dropped.recordLicense('xlsx:styles');

    for (let i = 0; i < 32; i++) {
      dropped.recordUnsupported('numFmt', `pattern-${i}`);
    }

    expect(dropped.count('numFmt:pattern-31')).toBe(1);
    expect(dropped.count('numFmt:other')).toBe(0);
  });

  it('should keep the license entries in list(), in recorded order', () => {
    const dropped = new DroppedFeatures();

    dropped.record('cellStyles');
    dropped.recordLicense('xlsx:comments');
    dropped.recordUnsupported('numFmt', 'x');
    dropped.recordLicense('xlsx:styles');

    expect(dropped.list()).toEqual(['cellStyles', 'license:xlsx:comments', 'numFmt:x', 'license:xlsx:styles']);
  });
});
