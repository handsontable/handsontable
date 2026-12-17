import SamplesGenerator from '../samplesGenerator';

describe('SamplesGenerator', () => {
  it('should throw an error if type is unsupported', () => {
    const sg = new SamplesGenerator();

    expect(() => {
      sg.generateSample('unsupported');
    }).toThrowWithCause('Unsupported sample type', { handsontable: true });
  });

  describe('resolveSampleCount', () => {
    it('should accept a whole number above zero', () => {
      expect(SamplesGenerator.resolveSampleCount(6)).toBe(6);
    });

    it('should accept a numeric string, so it compares equal to the same number', () => {
      // Stored raw, the string '6' compared as different from the number 6, and re-sending the
      // same intent as a numeric literal reported a change.
      expect(SamplesGenerator.resolveSampleCount('6')).toBe(6);
    });

    it('should floor a fractional value', () => {
      expect(SamplesGenerator.resolveSampleCount(2.5)).toBe(2);
    });

    it('should resolve values that cannot be a sample count to `null`', () => {
      // `true` and `[]` used to parse to NaN. Because `NaN !== NaN`, every later comparison
      // reported a change and the size cache was dropped on every `updateSettings` call, forever.
      // A negative count produced a `needed` value that collected no samples at all.
      expect(SamplesGenerator.resolveSampleCount(true)).toBe(null);
      expect(SamplesGenerator.resolveSampleCount([])).toBe(null);
      expect(SamplesGenerator.resolveSampleCount(' ')).toBe(null);
      expect(SamplesGenerator.resolveSampleCount(-1)).toBe(null);
      expect(SamplesGenerator.resolveSampleCount(0)).toBe(null);
      expect(SamplesGenerator.resolveSampleCount(null)).toBe(null);
      expect(SamplesGenerator.resolveSampleCount(undefined)).toBe(null);
    });
  });

  describe('applySamplingOptions', () => {
    it('should apply both options', () => {
      const sg = new SamplesGenerator();

      sg.applySamplingOptions({ samplingRatio: 10, allowDuplicates: true });

      expect(sg.getSampleCount()).toBe(10);
      expect(sg.allowDuplicates).toBe(true);
    });

    it('should restore the default sample count when `samplingRatio` is `null`', () => {
      const sg = new SamplesGenerator();

      sg.applySamplingOptions({ samplingRatio: 10, allowDuplicates: false });
      sg.applySamplingOptions({ samplingRatio: null, allowDuplicates: false });

      expect(sg.getSampleCount()).toBe(SamplesGenerator.SAMPLE_COUNT);
    });

    it('should report `true` when the sample count changes', () => {
      const sg = new SamplesGenerator();

      expect(sg.applySamplingOptions({ samplingRatio: 6, allowDuplicates: false })).toBe(true);
    });

    it('should report `true` when the duplicates policy changes', () => {
      const sg = new SamplesGenerator();

      expect(sg.applySamplingOptions({ samplingRatio: null, allowDuplicates: true })).toBe(true);
    });

    it('should report `false` when neither option changes', () => {
      const sg = new SamplesGenerator();

      sg.applySamplingOptions({ samplingRatio: 6, allowDuplicates: true });

      // The auto-size plugins re-measure on a `true`, and they re-apply these options on every
      // `updateSettings` call. Re-sending the same values must not report a change, or every
      // update would force a re-measure.
      expect(sg.applySamplingOptions({ samplingRatio: 6, allowDuplicates: true })).toBe(false);
    });

    it('should report `false` when an unusable ratio is re-sent', () => {
      const sg = new SamplesGenerator();

      // Both resolve to `null`. Left as NaN this never converged: the comparison was NaN !== NaN,
      // so the plugins re-measured on every single `updateSettings` call.
      sg.applySamplingOptions({ samplingRatio: true, allowDuplicates: false });

      expect(sg.applySamplingOptions({ samplingRatio: true, allowDuplicates: false })).toBe(false);
    });

    it('should report `false` when the same ratio arrives as a string and then a number', () => {
      const sg = new SamplesGenerator();

      sg.applySamplingOptions({ samplingRatio: '6', allowDuplicates: false });

      expect(sg.applySamplingOptions({ samplingRatio: 6, allowDuplicates: false })).toBe(false);
    });
  });

  it('should internally call `generateSamples` when calling `generateRowSamples`', () => {
    const sg = new SamplesGenerator();

    spyOn(sg, 'generateSamples').and.returnValue('test');

    const result = sg.generateRowSamples('first param', 'second param');

    expect(result).toBe('test');
    expect(sg.generateSamples.calls.count()).toBe(1);
    expect(sg.generateSamples.calls.argsFor(0)[0]).toBe('row');
    expect(sg.generateSamples.calls.argsFor(0)[1]).toBe('second param');
    expect(sg.generateSamples.calls.argsFor(0)[2]).toBe('first param');
  });

  it('should internally call `generateSamples` when calling `generateColumnSamples`', () => {
    const sg = new SamplesGenerator();

    spyOn(sg, 'generateSamples').and.returnValue('test');

    const result = sg.generateColumnSamples('first param', 'second param');

    expect(result).toBe('test');
    expect(sg.generateSamples.calls.count()).toBe(1);
    expect(sg.generateSamples.calls.argsFor(0)[0]).toBe('col');
    expect(sg.generateSamples.calls.argsFor(0)[1]).toBe('second param');
    expect(sg.generateSamples.calls.argsFor(0)[2]).toBe('first param');
  });

  it('should generate collection of Maps when range is passed as Number', () => {
    const sg = new SamplesGenerator();

    spyOn(sg, 'generateSample').and.callFake((type, range, index) => {
      const map = new Map();

      map.set(index, { type, range, index });

      return map;
    });

    const result = sg.generateSamples('row', 10, 1);

    expect(result instanceof Map).toBe(true);
    expect(result.size).toBe(1);
    expect(result.get(1).get(1).type).toBe('row');
  });

  it('should generate collection of Maps when range is passed as Object', () => {
    const sg = new SamplesGenerator();

    spyOn(sg, 'generateSample').and.callFake((type, range, index) => {
      const map = new Map();

      map.set(index, { type, range, index });

      return map;
    });

    const result = sg.generateSamples('col', 10, { from: 4, to: 12 });

    expect(result instanceof Map).toBe(true);
    expect(result.size).toBe(9);
    expect(result.get(7).get(7).type).toBe('col');
  });

  it('should generate row sample', () => {
    const sg = new SamplesGenerator((row, col) => {
      const data = [
        ['AA', { id: 2 }, 'C', [1, 2, 3, 4, 5], 123456789],
      ];

      return {
        value: data[row][col]
      };
    });

    spyOn(sg, 'dataFactory').and.callThrough();

    const result = sg.generateSample('row', { from: 0, to: 4 }, 0);

    expect(sg.dataFactory.calls.count()).toBe(5);
    expect(sg.dataFactory.calls.mostRecent().args[0]).toBe(0);
    expect(sg.dataFactory.calls.mostRecent().args[1]).toBe(4);
    expect(result instanceof Map).toBe(true);
    expect(result.size).toBe(4);
    expect(result.get('1').strings).toEqual([{ value: { id: 2 }, col: 1 }, { value: 'C', col: 2 }]);
    expect(result.get('2').strings).toEqual([{ value: 'AA', col: 0 }]);
  });

  it('should be possible to ignore generating row sample when `false` is returned', () => {
    const sg = new SamplesGenerator((row, col) => {
      const data = [
        ['AA', false, 'C', 123456789],
      ];

      if (data[row][col] === false) {
        return false;
      }

      return {
        value: data[row][col]
      };
    });

    spyOn(sg, 'dataFactory').and.callThrough();

    const result = sg.generateSample('row', { from: 0, to: 3 }, 0);

    expect(result.size).toBe(3);

    expect(Array.from(result.keys())).toEqual(['2', '1', '9']);
    expect(result.get('2').strings).toEqual([{ value: 'AA', col: 0 }]);
    expect(result.get('1').strings).toEqual([{ value: 'C', col: 2 }]);
    expect(result.get('9').strings).toEqual([{ value: 123456789, col: 3 }]);
  });

  it('should generate row sample with limited generated items (when the data source contains the same values)', () => {
    const sg = new SamplesGenerator((row, col) => {
      const data = [
        [true, true, true, true, true, true, true, true, true, true],
      ];

      return {
        value: data[row][col]
      };
    });

    spyOn(sg, 'dataFactory').and.callThrough();

    const result = sg.generateSample('row', { from: 0, to: 9 }, 0);

    expect(result.size).toBe(1);
    expect(result.get('4').strings).toEqual([{ col: 0, value: true }]);
  });

  it('should generate row sample controlled by `bundleSeed` (in case of collecting more samples despite their repeatability)', () => {
    let seedIndex = 0;
    const data = [
      [true, true, true, true, true, true, true, true, true, true],
    ];
    const sg = new SamplesGenerator((row, col) => {
      seedIndex += 1;

      return {
        value: data[row][col],
        bundleSeed: `${seedIndex}`,
      };
    });

    spyOn(sg, 'dataFactory').and.callThrough();

    const result = sg.generateSample('row', { from: 0, to: 9 }, 0);

    expect(result.size).toBe(10);
    expect(result.get('1').strings).toEqual([{ col: 0, value: true }]);
    expect(result.get('2').strings).toEqual([{ col: 1, value: true }]);
    expect(result.get('3').strings).toEqual([{ col: 2, value: true }]);
    expect(result.get('4').strings).toEqual([{ col: 3, value: true }]);
    expect(result.get('5').strings).toEqual([{ col: 4, value: true }]);
    expect(result.get('6').strings).toEqual([{ col: 5, value: true }]);
    expect(result.get('7').strings).toEqual([{ col: 6, value: true }]);
    expect(result.get('8').strings).toEqual([{ col: 7, value: true }]);
    expect(result.get('9').strings).toEqual([{ col: 8, value: true }]);
    expect(result.get('10').strings).toEqual([{ col: 9, value: true }]);
  });

  describe('row samples of cells that come with the width they are drawn at', () => {
    const createGenerator = (cells) => {
      return new SamplesGenerator((row, col) => cells[col]);
    };
    const sampledColumns = (sg, cells, seed) => {
      return sg.generateSample('row', { from: 0, to: cells.length - 1 }, 0).get(seed).strings.map(({ col }) => col);
    };

    it('should also sample a narrower cell that the limit of samples per length leaves out', () => {
      const cells = [
        { value: 'AA', width: 100 },
        { value: 'BB', width: 100 },
        { value: 'CC', width: 100 },
        { value: 'DD', width: 100 },
        { value: 'EE', width: 50 },
      ];

      expect(sampledColumns(createGenerator(cells), cells, '2')).toEqual([0, 1, 2, 4]);
    });

    it('should also sample a value that was already sampled when a narrower cell holds it', () => {
      const cells = [
        { value: 'AA', width: 100 },
        { value: 'AA', width: 80 },
        { value: 'AA', width: 50 },
        { value: 'AA', width: 60 },
      ];

      expect(sampledColumns(createGenerator(cells), cells, '2')).toEqual([0, 2]);
    });

    it('should sample every narrow cell with the same value when duplicates are allowed', () => {
      const cells = [
        { value: 'AA', width: 100 },
        { value: 'AA', width: 100 },
        { value: 'AA', width: 100 },
        { value: 'AA', width: 60 },
        { value: 'AA', width: 50 },
      ];
      const sg = createGenerator(cells);

      sg.allowDuplicates = true;

      expect(sampledColumns(sg, cells, '2')).toEqual([0, 1, 2, 4, 3]);
    });

    it('should add no more narrow cells than the number of samples per length', () => {
      const cells = [
        { value: 'AA', width: 100 },
        { value: 'BB', width: 100 },
        { value: 'CC', width: 70 },
        { value: 'DD', width: 60 },
        { value: 'EE', width: 50 },
      ];
      const sg = createGenerator(cells);

      sg.customSampleCount = 2;

      expect(sampledColumns(sg, cells, '2')).toEqual([0, 1, 4, 3]);
    });

    it('should pick the narrow cells for each length separately', () => {
      const cells = [
        { value: 'AA', width: 100 },
        { value: 'B', width: 100 },
        { value: 'CC', width: 50 },
        { value: 'D', width: 40 },
      ];
      const sg = createGenerator(cells);

      sg.customSampleCount = 1;

      const result = sg.generateSample('row', { from: 0, to: 3 }, 0);

      expect(result.get('2').strings).toEqual([{ value: 'AA', col: 0 }, { value: 'CC', col: 2 }]);
      expect(result.get('1').strings).toEqual([{ value: 'B', col: 1 }, { value: 'D', col: 3 }]);
    });

    it('should add nothing when the cells are equally wide, or when they are wider than the sampled ones', () => {
      const equal = ['AA', 'BB', 'CC', 'DD', 'EE'].map(value => ({ value, width: 100 }));
      const wider = ['AA', 'BB', 'CC', 'DD', 'EE'].map((value, index) => ({ value, width: 100 + index }));

      expect(sampledColumns(createGenerator(equal), equal, '2')).toEqual([0, 1, 2]);
      expect(sampledColumns(createGenerator(wider), wider, '2')).toEqual([0, 1, 2]);
    });

    it('should not pick a cell that comes without a width', () => {
      const cells = [
        { value: 'AA', width: 100 },
        { value: 'BB', width: 100 },
        { value: 'CC', width: 100 },
        { value: 'DD' },
      ];

      expect(sampledColumns(createGenerator(cells), cells, '2')).toEqual([0, 1, 2]);
    });

    it('should sample the narrow cells when a sampled cell comes without a width', () => {
      const unsized = [
        { value: 'AA' },
        { value: 'BB' },
        { value: 'CC' },
        { value: 'DD', width: 50 },
      ];
      const repeated = [
        { value: 'AA' },
        { value: 'AA', width: 50 },
      ];
      const mixed = [
        { value: 'AA' },
        { value: 'BB' },
        { value: 'CC', width: 60 },
        { value: 'DD', width: 80 },
      ];

      expect(sampledColumns(createGenerator(unsized), unsized, '2')).toEqual([0, 1, 2, 3]);
      expect(sampledColumns(createGenerator(repeated), repeated, '2')).toEqual([0, 1]);
      expect(sampledColumns(createGenerator(mixed), mixed, '2')).toEqual([0, 1, 2, 3]);
    });

    it('should leave a bucket with a custom `bundleSeed` alone', () => {
      const cells = ['AA', 'BB', 'CC', 'DD'].map((value, index) => ({
        value, width: 100 - index, bundleSeed: 'custom'
      }));

      expect(sampledColumns(createGenerator(cells), cells, 'custom')).toEqual([0, 1, 2]);
    });
  });

  it('should generate column sample', () => {
    const sg = new SamplesGenerator((row, col) => {
      const data = [
        [1, 2, 3, 44],
        ['AA', 'BB', 'C', 'D'],
        ['zz', 'xxx', 'c-c', 'vvvvv'],
        [[1], [1, 2], [1, 2], [4]],
        [{ id: 1 }, { id: 2 }, { id: 3 }, { id: 4 }],
      ];

      return {
        value: data[row][col]
      };
    });

    spyOn(sg, 'dataFactory').and.callThrough();

    const result = sg.generateSample('col', { from: 0, to: 4 }, 3);

    expect(sg.dataFactory.calls.count()).toBe(5);
    expect(sg.dataFactory.calls.mostRecent().args[0]).toBe(4);
    expect(sg.dataFactory.calls.mostRecent().args[1]).toBe(3);
    expect(result instanceof Map).toBe(true);
    expect(result.size).toBe(3);
    expect(result.get('1').strings).toEqual([
      { value: 'D', row: 1 }, { value: [4], row: 3 }, { value: { id: 4 }, row: 4 }
    ]);
    expect(result.get('2').strings).toEqual([{ value: 44, row: 0 }]);
  });

  it('should be possible to ignore generating column sample when `false` is returned', () => {
    const sg = new SamplesGenerator((row, col) => {
      const data = [
        ['AA'],
        [false],
        ['C'],
        [123456789],
      ];

      if (data[row][col] === false) {
        return false;
      }

      return {
        value: data[row][col]
      };
    });

    spyOn(sg, 'dataFactory').and.callThrough();

    const result = sg.generateSample('col', { from: 0, to: 3 }, 0);

    expect(result.size).toBe(3);

    expect(Array.from(result.keys())).toEqual(['2', '1', '9']);
    expect(result.get('2').strings).toEqual([{ value: 'AA', row: 0 }]);
    expect(result.get('1').strings).toEqual([{ value: 'C', row: 2 }]);
    expect(result.get('9').strings).toEqual([{ value: 123456789, row: 3 }]);
  });

  it('should generate column sample with limited generated items (when the data source contains the same values)', () => {
    const sg = new SamplesGenerator((row, col) => {
      const data = [
        [true],
        [true],
        [true],
        [true],
        [true],
        [true],
        [true],
        [true],
        [true],
        [true],
      ];

      return {
        value: data[row][col]
      };
    });

    spyOn(sg, 'dataFactory').and.callThrough();

    const result = sg.generateSample('col', { from: 0, to: 9 }, 0);

    expect(result.size).toBe(1);
    expect(result.get('4').strings).toEqual([{ row: 0, value: true }]);
  });

  it('should generate column sample controlled by `bundleSeed` (in case of collecting more samples despite their repeatability)', () => {
    let seedIndex = 0;
    const data = [
      [true],
      [true],
      [true],
      [true],
      [true],
      [true],
      [true],
      [true],
      [true],
      [true],
    ];

    const sg = new SamplesGenerator((row, col) => {
      seedIndex += 1;

      return {
        value: data[row][col],
        bundleSeed: `${seedIndex}`,
      };
    });

    spyOn(sg, 'dataFactory').and.callThrough();

    const result = sg.generateSample('col', { from: 0, to: 9 }, 0);

    expect(result.size).toBe(10);
    expect(result.get('1').strings).toEqual([{ row: 0, value: true }]);
    expect(result.get('2').strings).toEqual([{ row: 1, value: true }]);
    expect(result.get('3').strings).toEqual([{ row: 2, value: true }]);
    expect(result.get('4').strings).toEqual([{ row: 3, value: true }]);
    expect(result.get('5').strings).toEqual([{ row: 4, value: true }]);
    expect(result.get('6').strings).toEqual([{ row: 5, value: true }]);
    expect(result.get('7').strings).toEqual([{ row: 6, value: true }]);
    expect(result.get('8').strings).toEqual([{ row: 7, value: true }]);
    expect(result.get('9').strings).toEqual([{ row: 8, value: true }]);
    expect(result.get('10').strings).toEqual([{ row: 9, value: true }]);
  });

  it('should generate samples from an explicit list of indexes passed as the range', () => {
    const data = [['a'], ['bb'], ['ccc'], ['dddd'], ['eeeee']];
    const sg = new SamplesGenerator((row, col) => ({ value: data[row][col] }));

    const result = sg.generateSample('col', [1, 4], 0);

    expect(result.size).toBe(2);
    expect(result.get('2').strings).toEqual([{ row: 1, value: 'bb' }]);
    expect(result.get('5').strings).toEqual([{ row: 4, value: 'eeeee' }]);
  });

  it('should accumulate samples into an existing map across separate calls', () => {
    const data = [['a'], ['b'], ['c'], ['d'], ['e']];
    const sg = new SamplesGenerator((row, col) => ({ value: data[row][col] }));

    const samples = sg.generateSample('col', { from: 0, to: 1 }, 0);

    expect(samples.get('1').strings.length).toBe(2);

    const result = sg.generateSample('col', { from: 2, to: 4 }, 0, samples);

    expect(result).toBe(samples);
    // The per-bucket sample limit (3) applies across both calls.
    expect(result.get('1').strings.length).toBe(3);
    expect(result.get('1').strings).toEqual([
      { row: 0, value: 'a' },
      { row: 1, value: 'b' },
      { row: 2, value: 'c' },
    ]);
  });

  it('should detect duplicates across accumulated calls', () => {
    const data = [['same'], ['same'], ['same']];
    const sg = new SamplesGenerator((row, col) => ({ value: data[row][col] }));

    const samples = sg.generateSample('col', { from: 0, to: 0 }, 0);
    const result = sg.generateSample('col', { from: 1, to: 2 }, 0, samples);

    expect(result.get('4').strings.length).toBe(1);
  });

  it('should generate samples from already-known values, bypassing the data factory', () => {
    const dataFactory = jasmine.createSpy('dataFactory');
    const sg = new SamplesGenerator(dataFactory);

    const result = sg.generateSampleFromValues('col', [
      { index: 3, value: 'aa' },
      { index: 7, value: 'bb' },
      { index: 9, value: 'cccc' },
    ]);

    expect(dataFactory).not.toHaveBeenCalled();
    expect(result.size).toBe(2);
    expect(result.get('2').strings).toEqual([
      { row: 3, value: 'aa' },
      { row: 7, value: 'bb' },
    ]);
    expect(result.get('4').strings).toEqual([{ row: 9, value: 'cccc' }]);
  });

  it('should throw an error when `generateSampleFromValues` is called with an unsupported type', () => {
    const sg = new SamplesGenerator(() => ({ value: '' }));

    expect(() => {
      sg.generateSampleFromValues('unsupported', []);
    }).toThrowWithCause('Unsupported sample type', { handsontable: true });
  });
});
