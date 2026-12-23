describe('ColHeader', () => {
  const id = 'testContainer';

  beforeEach(function() {
    this.$container = $(`<div id="${id}"></div>`).appendTo('body');
  });

  afterEach(function() {
    if (this.$container) {
      destroy();
      this.$container.remove();
    }
  });

  it('should not show col headers by default', async() => {
    handsontable();

    expect(spec().$container.find('thead th').length).toEqual(0);
  });

  it('should show col headers if true', async() => {
    handsontable({
      colHeaders: true
    });

    expect(spec().$container.find('thead th').length).toBeGreaterThan(0);
  });

  it('should show col headers if height is set to "auto"', async() => {
    const layout = getThemeLayout();

    handsontable({
      colHeaders: true,
      height: 'auto',
    });

    // TH content height + 1px border on top (the grid's frame) + the header's own 1px
    // border-bottom, which it carries at every scroll position since DEV-2786.
    expect(spec().$container.find('.handsontable.ht_clone_top').height())
      .toEqual(layout.defaultDataRowHeight + layout.cellBorderWidth);
  });

  it('should properly calculate colHeaders\' overlay width', async() => {
    handsontable({
      colHeaders: true,
      startCols: 5,
      startRows: 1,
      width: 250,
      height: 100,
      colWidths: 50,
    });

    const cloneTop = spec().$container.find('.ht_clone_top');
    const masterHolder = spec().$container.find('.ht_master .wtHolder');

    expect(cloneTop.width()).toBe(masterHolder.width());

    await alter('insert_row_below', null, 10);

    expect(cloneTop.width()).toBeLessThan(masterHolder.width());
  });

  it('should show default columns headers labelled A-(Z * n)', async() => {
    const startCols = 5;

    handsontable({
      startCols,
      colHeaders: true
    });

    const ths = getHtCore().find('thead th');

    expect(ths.length).toEqual(startCols);
    expect($.trim(ths.eq(0).text())).toEqual('A');
    expect($.trim(ths.eq(1).text())).toEqual('B');
    expect($.trim(ths.eq(2).text())).toEqual('C');
    expect($.trim(ths.eq(3).text())).toEqual('D');
    expect($.trim(ths.eq(4).text())).toEqual('E');
  });

  it('should show default columns headers labelled A-(Z * n) when columns as an array is present', async() => {
    const startCols = 5;

    handsontable({
      startCols,
      colHeaders: true,
      columns: [{}, {}, {}, {}, {}]
    });

    const ths = getHtCore().find('thead th');

    expect(ths.length).toEqual(startCols);
    expect($.trim(ths.eq(0).text())).toEqual('A');
    expect($.trim(ths.eq(1).text())).toEqual('B');
    expect($.trim(ths.eq(2).text())).toEqual('C');
    expect($.trim(ths.eq(3).text())).toEqual('D');
    expect($.trim(ths.eq(4).text())).toEqual('E');
  });

  it('should show default columns headers labelled A-(Z * n) when columns as a function is present', async() => {
    const startCols = 5;

    handsontable({
      startCols,
      colHeaders: true,
      columns() {
        return {};
      }
    });

    const ths = getHtCore().find('thead th');

    expect(ths.length).toEqual(startCols);
    expect($.trim(ths.eq(0).text())).toEqual('A');
    expect($.trim(ths.eq(1).text())).toEqual('B');
    expect($.trim(ths.eq(2).text())).toEqual('C');
    expect($.trim(ths.eq(3).text())).toEqual('D');
    expect($.trim(ths.eq(4).text())).toEqual('E');
  });

  it('should show col headers with custom label', async() => {
    const startCols = 5;

    handsontable({
      startCols,
      colHeaders: ['First', 'Second', 'Third']
    });

    const ths = getHtCore().find('thead th');

    expect(ths.length).toEqual(startCols);
    expect($.trim(ths.eq(0).text())).toEqual('First');
    expect($.trim(ths.eq(1).text())).toEqual('Second');
    expect($.trim(ths.eq(2).text())).toEqual('Third');
    expect($.trim(ths.eq(3).text())).toEqual('D');
    expect($.trim(ths.eq(4).text())).toEqual('E');
  });

  it('should not show col headers if false', async() => {
    handsontable({
      colHeaders: false
    });

    expect(spec().$container.find('th.htColHeader').length).toEqual(0);
  });

  it('should hide columns headers after updateSettings', async() => {
    handsontable({
      startCols: 100,
      startRows: 100,
      width: 250,
      height: 200,
      colHeaders: true
    });
    let headers = getHtCore().find('thead th').length;

    expect(headers).toBeGreaterThan(0);
    expect(getTopClone().find('thead th').length).toBe(headers);

    await updateSettings({
      colHeaders: false
    });

    headers = getHtCore().find('thead th').length;

    expect(headers).toBe(0);
    expect(getTopClone().width()).toBe(0);
  });

  it('should show/hide columns headers after updateSettings', async() => {
    handsontable({
      startCols: 5,
      colHeaders: true
    });

    expect(getHtCore().find('thead th').length).toEqual(5);
    expect(getTopClone().find('thead th').length).toEqual(5);

    await updateSettings({
      colHeaders: false
    });

    expect(getHtCore().find('thead th').length).toEqual(0);
    expect(getTopClone().width()).toEqual(0);

    await updateSettings({
      colHeaders: true
    });

    expect(getHtCore().find('thead th').length).toEqual(5);
    expect(getTopClone().width()).toBeGreaterThan(0);

    await updateSettings({
      colHeaders: false
    });

    expect(getHtCore().find('thead th').length).toEqual(0);
    expect(getTopClone().width()).toEqual(0);
  });

  it('should show columns headers after updateSettings', async() => {
    handsontable({
      startCols: 5,
      colHeaders: false
    });

    expect(getHtCore().find('thead th').length).toEqual(0);
    expect(getTopClone().find('thead th').length).toEqual(0);

    await updateSettings({
      colHeaders: true
    });

    expect(getHtCore().find('thead th').length).toEqual(5);
    expect(getTopClone().find('thead th').length).toEqual(5);
  });

  it('should show new columns headers after updateSettings', async() => {
    handsontable({
      startCols: 3,
      colHeaders: ['A', 'B', 'C']
    });

    const htCore = getHtCore();

    expect(htCore.find('thead th:eq(0)').text()).toEqual('A');
    expect(htCore.find('thead th:eq(1)').text()).toEqual('B');
    expect(htCore.find('thead th:eq(2)').text()).toEqual('C');

    await updateSettings({
      colHeaders: ['X', 'Y', 'Z']
    });

    expect(htCore.find('thead th:eq(0)').text()).toEqual('X');
    expect(htCore.find('thead th:eq(1)').text()).toEqual('Y');
    expect(htCore.find('thead th:eq(2)').text()).toEqual('Z');

  });

  it('should remove the column-headers-related css class from the Handsontable container after disabling the' +
    ' `colHeaders` option using the updateSettings method and add the same css class after re-enabling the option in' +
    ' the same way', async() => {
    handsontable({
      startCols: 2,
      startRows: 2,
      colHeaders: true
    });

    expect(hot().rootElement.className).toContain('htColumnHeaders');

    hot().updateSettings({
      colHeaders: false
    });

    expect(hot().rootElement.className).not.toContain('htColumnHeaders');

    hot().updateSettings({
      colHeaders: true
    });

    expect(hot().rootElement.className).toContain('htColumnHeaders');
  });

  it('should be possible to define colHeaders with a function', async() => {
    handsontable({
      startCols: 2,
      colHeaders(col) {
        switch (col) {
          case 0:
            return 'One';
          case 1:
            return 'Two';
          default:
            break;
        }
      }
    });

    const htCore = getHtCore();

    expect(htCore.find('thead th:eq(0)').text()).toEqual('One');
    expect(htCore.find('thead th:eq(1)').text()).toEqual('Two');
  });

  it('should be possible to set HTML in colHeaders', async() => {
    handsontable({
      startCols: 2,
      colHeaders: ['One <input type="checkbox">', 'Two <input type="checkbox">']
    });

    const htCore = getHtCore();

    expect(htCore.find('thead th:eq(0) input[type=checkbox]').length).toEqual(1);
    expect(htCore.find('thead th:eq(1) input[type=checkbox]').length).toEqual(1);
  });

  it('should be possible to set colHeaders when columns array is present', async() => {
    handsontable({
      startCols: 2,
      colHeaders: ['One', 'Two'],
      columns: [
        { type: 'text' },
        { type: 'text' }
      ]
    });

    const htCore = getHtCore();

    expect(htCore.find('thead th:eq(0)').text()).toEqual('One');
    expect(htCore.find('thead th:eq(1)').text()).toEqual('Two');
  });

  it('should be possible to set colHeaders when columns function is present', async() => {
    handsontable({
      startCols: 2,
      colHeaders: ['One', 'Two'],
      columns(column) {
        let colMeta = { type: 'text' };

        if ([0, 1].indexOf(column) < 0) {
          colMeta = null;
        }

        return colMeta;
      }
    });

    const htCore = getHtCore();

    expect(htCore.find('thead th:eq(0)').text()).toEqual('One');
    expect(htCore.find('thead th:eq(1)').text()).toEqual('Two');
  });

  it('should be possible to set colHeaders using columns title property', async() => {
    handsontable({
      startCols: 2,
      colHeaders: ['One', 'Two'],
      columns: [
        { type: 'text', title: 'Special title' },
        { type: 'text' }
      ]
    });

    const htCore = getHtCore();

    expect(htCore.find('thead th:eq(0)').text()).toEqual('Special title');
    expect(htCore.find('thead th:eq(1)').text()).toEqual('Two');
  });

  it('should be possible to set colHeaders using columns title property when columns is a function', async() => {
    handsontable({
      startCols: 2,
      colHeaders: ['One', 'Two'],
      columns(column) {
        let colMeta = { type: 'text' };

        if (column === 0) {
          colMeta.title = 'Special title';
        }
        if ([0, 1].indexOf(column) < 0) {
          colMeta = null;
        }

        return colMeta;
      }
    });

    const htCore = getHtCore();

    expect(htCore.find('thead th:eq(0)').text()).toEqual('Special title');
    expect(htCore.find('thead th:eq(1)').text()).toEqual('Two');
  });

  it('should resize all the column headers in the overlays, according to the other overlays\' height', async() => {
    handsontable({
      startCols: 5,
      colHeaders: ['a', 'a', 'a', 'a<BR>a', 'a'],
      fixedColumnsStart: 2
    });

    const topHeaderExample = $('.ht_clone_top').find('thead tr:first-child th:nth-child(1)');
    const masterHeaderExample = $('.ht_master').find('thead tr:first-child th:nth-child(3)');

    expect(topHeaderExample.height()).toEqual(masterHeaderExample.height());
  });

  it('should not let columnHeaderHeight override the actual measured height when content is taller (#12198)', async() => {
    const style = document.createElement('style');

    style.textContent = '.wrapHeader { white-space: normal !important; overflow: visible !important; }';
    document.head.appendChild(style);

    spec().$container.css('width', '600px');

    handsontable({
      data: createSpreadsheetData(3, 11),
      colWidths: 80,
      rowHeaders: true,
      colHeaders(index) {
        return `Col ${index + 1} really long header`;
      },
      columnHeaderHeight: 50,
      height: 'auto',
      headerClassName: 'wrapHeader',
    });

    await sleep(100);

    const masterThead = spec().$container.find('.ht_master thead')[0];
    const inlineStartThead = spec().$container.find('.ht_clone_inline_start thead')[0];

    expect(masterThead.offsetHeight).toBeGreaterThan(50);
    expect(Math.abs(inlineStartThead.offsetHeight - masterThead.offsetHeight)).toBeLessThanOrEqual(1);

    style.remove();
  });

  it('should align row headers when columnHeaderHeight is larger than content height (#12198)', async() => {
    const style = document.createElement('style');

    style.textContent = '.wrapHeader { white-space: normal !important; overflow: visible !important; }';
    document.head.appendChild(style);

    spec().$container.css('width', '600px');

    handsontable({
      data: createSpreadsheetData(3, 11),
      colWidths: 80,
      rowHeaders: true,
      colHeaders(index) {
        return `Col ${index + 1} really long header`;
      },
      columnHeaderHeight: 132,
      height: 'auto',
      headerClassName: 'wrapHeader',
    });

    await sleep(100);

    const masterThead = spec().$container.find('.ht_master thead')[0];
    const inlineStartThead = spec().$container.find('.ht_clone_inline_start thead')[0];

    expect(Math.abs(inlineStartThead.offsetHeight - masterThead.offsetHeight)).toBeLessThanOrEqual(1);

    const masterFirstRow = spec().$container.find('.ht_master tbody tr:first-child')[0];
    const inlineStartFirstRow = spec().$container.find('.ht_clone_inline_start tbody tr:first-child')[0];

    if (masterFirstRow && inlineStartFirstRow) {
      expect(Math.abs(
        masterFirstRow.getBoundingClientRect().top - inlineStartFirstRow.getBoundingClientRect().top
      )).toBeLessThan(2);
    }

    style.remove();
  });

  it('should keep the tallest header height even when shorter columns are processed after it (#12198)', async() => {
    handsontable({
      data: createSpreadsheetData(3, 5),
      colWidths: 80,
      rowHeaders: true,
      colHeaders: ['a<br>b<br>c<br>d', 'B', 'C', 'D', 'E'],
      columnHeaderHeight: 30,
      height: 'auto',
    });

    const masterThead = spec().$container.find('.ht_master thead')[0];
    const inlineStartThead = spec().$container.find('.ht_clone_inline_start thead')[0];

    expect(masterThead.offsetHeight).toBeGreaterThan(30);
    expect(Math.abs(inlineStartThead.offsetHeight - masterThead.offsetHeight)).toBeLessThanOrEqual(1);
  });

  it('should keep all overlay THEAD heights in sync when a wrapped header in the frozen region is taller than the scrollable headers, under fractional zoom (#12632)', async() => {
    const style = document.createElement('style');

    style.textContent = '.wrapHeader { white-space: normal !important; }';
    document.head.appendChild(style);

    spec().$container.css('width', '400px');

    // This bug only manifests at a non-integer devicePixelRatio (browser zoom != 100%), where the
    // tall wrapped frozen header overflows the applied header height by a sub-pixel amount that the
    // master THEAD (which never renders the frozen header) does not pick up. The global `afterEach`
    // restores the default device pixel ratio after this spec.
    await setDeviceScaleFactor(0.9);

    handsontable({
      data: createSpreadsheetData(100, 50),
      colWidths: 100,
      fixedColumnsStart: 2,
      rowHeaders: false,
      // The long, wrapping header sits inside the frozen region (column 1). It is never rendered
      // in the master THEAD, only in the frozen overlays, so the master/top THEADs must be synced
      // to the frozen overlays' (taller) height for the body rows to stay aligned.
      colHeaders: ['A', 'This is a very long header that wraps onto multiple lines', 'C', 'D'],
      columnHeaderHeight: 23,
      height: 320,
      headerClassName: 'wrapHeader',
    });

    await sleep(100);

    const theadHeight = sel => spec().$container.find(`${sel} thead`)[0].getBoundingClientRect().height;

    // The frozen header is taller than the configured columnHeaderHeight.
    expect(theadHeight('.ht_master')).toBeGreaterThan(23);

    // Scroll horizontally to the far right, then vertically to the last row. The master/top THEADs
    // now render only short scrollable headers, while the frozen overlays still show the tall
    // wrapped header. Before the fix the overlay THEADs diverged by ~1px (more under zoom),
    // shifting the frozen rows out of alignment.
    await scrollViewportTo({ col: countCols() - 1 });
    await sleep(50);
    await scrollViewportTo({ row: countRows() - 1, verticalSnap: 'bottom' });
    await sleep(100);

    const masterHeight = theadHeight('.ht_master');

    expect(Math.abs(theadHeight('.ht_clone_top_inline_start_corner') - masterHeight)).toBeLessThan(0.5);
    expect(Math.abs(theadHeight('.ht_clone_inline_start') - masterHeight)).toBeLessThan(0.5);
    expect(Math.abs(theadHeight('.ht_clone_top') - masterHeight)).toBeLessThan(0.5);

    style.remove();
  });

  it('should allow defining custom column header height using the columnHeaderHeight config option', async() => {
    handsontable({
      startCols: 3,
      colHeaders: true,
      columnHeaderHeight: 40
    });

    await render();

    expect(spec().$container.find('.ht_master th').eq(0).height()).toEqual(38); // border-box 40px minus the row's 1px top frame and its own 1px border-bottom
  });

  it('should not let the `modifyColumnHeaderHeight` hook override an explicit `columnHeaderHeight` option', async() => {
    handsontable({
      startCols: 3,
      colHeaders: true,
      columnHeaderHeight: 40,
      // A plugin/hook (e.g. AutoRowSize) reporting a taller header must NOT override the explicit
      // `columnHeaderHeight` option — the option caps the header height.
      modifyColumnHeaderHeight() {
        return 100;
      }
    });

    await render();

    expect(spec().$container.find('.ht_master th').eq(0).height()).toEqual(38); // border-box 40px minus the row's 1px top frame and its own 1px border-bottom
  });

  it('should allow defining custom column header heights using the columnHeaderHeight config option, when multiple column header levels are defined', async() => {
    handsontable({
      startCols: 3,
      colHeaders: true,
      columnHeaderHeight: [45, 65],
      afterGetColumnHeaderRenderers(array) {
        array.push((index, TH) => {
          TH.innerHTML = '';

          const div = document.createElement('div');
          const span = document.createElement('span');

          div.className = 'relative';
          span.className = 'colHeader';

          span.innerText = index;

          div.appendChild(span);
          TH.appendChild(div);
        });

        return array;
      }
    });

    await render();

    expect(spec().$container.find('.handsontable.ht_clone_top tr:nth-child(1) th:nth-child(1)').height())
      .toEqual(43);

    // The last head row: border-box 65px minus its own 1px border-bottom (DEV-2786).
    expect(spec().$container.find('.handsontable.ht_clone_top tr:nth-child(2) th:nth-child(1)').height()).toEqual(64);
  });

  it('should display auto-generated headers (the `colHeaders` is set to `true`) in the original order even when columns have been moved', async() => {
    handsontable({
      rowHeaders: true,
      colHeaders: true,
      startCols: 3,
      startRows: 1
    });
    const htCore = getHtCore();

    columnIndexMapper().setIndexesSequence([2, 1, 0]);

    await render();

    expect(htCore.find('thead th:eq(0)').text()).toEqual(' '); // Row header
    expect(htCore.find('thead th:eq(1)').text()).toEqual('A');
    expect(htCore.find('thead th:eq(2)').text()).toEqual('B');
    expect(htCore.find('thead th:eq(3)').text()).toEqual('C');
  });

  it('should move the defined headers with columns when the `colHeaders` option is set to a custom value and columns have been moved', async() => {
    handsontable({
      rowHeaders: true,
      colHeaders: ['0', '1', '2'],
      startCols: 3,
      startRows: 1,
    });
    const htCore = getHtCore();

    columnIndexMapper().setIndexesSequence([2, 1, 0]);

    await render();

    expect(htCore.find('thead th:eq(0)').text()).toEqual(' '); // Row header
    expect(htCore.find('thead th:eq(1)').text()).toEqual('2');
    expect(htCore.find('thead th:eq(2)').text()).toEqual('1');
    expect(htCore.find('thead th:eq(3)').text()).toEqual('0');
  });
});
