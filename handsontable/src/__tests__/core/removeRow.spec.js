describe('Core.alter', () => {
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

  const arrayOfNestedObjects = function() {
    return [
      { id: 1,
        name: {
          first: 'Ted',
          last: 'Right'
        },
        address: 'Street Name',
        zip: '80410',
        city: 'City Name' },
      { id: 2,
        name: {
          first: 'Frank',
          last: 'Honest'
        },
        address: 'Street Name',
        zip: '80410',
        city: 'City Name' },
      { id: 3,
        name: {
          first: 'Joan',
          last: 'Well'
        },
        address: 'Street Name',
        zip: '80410',
        city: 'City Name' }
    ];
  };

  describe('`remove_row` action', () => {
    describe('for multiple items at once', () => {
      it('should remove rows when index groups are passed in ascending order', async() => {
        handsontable({
          data: createSpreadsheetData(15, 5),
        });
        // [[rowVisualIndex, amountRowsToRemove] ...]
        await alter('remove_row', [[1, 3], [5, 1], [7, 3], [11, 2]]);
        // It remove rows as follow:
        //     1--------3      5-1     7---------3       11-----2
        // A1, A2, A3, A4, A5, A6, A7, A8, A9, A10, A11, A12, A13, A14, A15
        //
        // Result: A1, A5, A7, A11, A14, A15

        expect(getDataAtCol(0)).toEqual(['A1', 'A5', 'A7', 'A11', 'A14', 'A15']);
        expect(getData().length).toBe(6);
      });

      it('should remove rows when index groups are passed in descending order', async() => {
        handsontable({
          data: createSpreadsheetData(15, 5),
        });
        // [[rowVisualIndex, amountRowsToRemove] ...]
        await alter('remove_row', [[11, 2], [7, 3], [5, 1], [1, 3]]);
        // It remove rows as follow:
        //     1--------3      5-1     7---------3       11-----2
        // A1, A2, A3, A4, A5, A6, A7, A8, A9, A10, A11, A12, A13, A14, A15
        //
        // Result: A1, A5, A7, A11, A14, A15

        expect(getDataAtCol(0)).toEqual(['A1', 'A5', 'A7', 'A11', 'A14', 'A15']);
        expect(getData().length).toBe(6);
      });

      it('should remove rows when index groups are passed as intersecting values', async() => {
        handsontable({
          data: createSpreadsheetData(15, 5),
        });
        // [[rowVisualIndex, amountRowsToRemove] ...]
        await alter('remove_row', [[1, 3], [4, 2], [5, 5], [11, 1]]);
        // It remove rows as follow:
        //     1---------------------------------9       11-1
        // A1, A2, A3, A4, A5, A6, A7, A8, A9, A10, A11, A12, A13, A14, A15
        //
        // Result: A1, A11, A13, A14, A15

        expect(getDataAtCol(0)).toEqual(['A1', 'A11', 'A13', 'A14', 'A15']);
        expect(getData().length).toBe(5);
      });

      it('should remove a row from a grid with hundreds of thousands of rows', async() => {
        const rows = [];

        for (let i = 0; i < 200000; i++) {
          rows.push([i]);
        }

        handsontable({
          data: rows,
        });

        await alter('remove_row', 0, 1);

        expect(countRows()).toBe(199999);
        expect(getDataAtCell(0, 0)).toBe(1);
      });

      it('should remove rows when index groups are passed as intersecting values (the second scenario)', async() => {
        handsontable({
          data: createSpreadsheetData(15, 5),
        });
        // [[rowVisualIndex, amountRowsToRemove] ...]
        await alter('remove_row', [[1, 3], [2, 1], [5, 2]]);
        // It remove columns as follow:
        //     1--------3      5----2
        // A1, A2, A3, A4, A5, A6, A7, A8, A9, A10, A11, A12, A13, A14, A15
        //
        // Result: A1, A5, A8, A9, A10, A11, A12, A13, A14, A15

        expect(getDataAtCol(0)).toEqual(['A1', 'A5', 'A8', 'A9', 'A10', 'A11', 'A12', 'A13', 'A14', 'A15']);
        expect(getData().length).toBe(10);
      });

      it('should remove rows when index groups are passed as intersecting values (placed randomly)', async() => {
        handsontable({
          data: createSpreadsheetData(15, 5),
        });
        // [[rowVisualIndex, amountRowsToRemove] ...]
        await alter('remove_row', [[4, 2], [11, 1], [5, 5], [1, 3]]);
        // It remove rows as follow:
        //     1---------------------------------9       11-1
        // A1, A2, A3, A4, A5, A6, A7, A8, A9, A10, A11, A12, A13, A14, A15
        //
        // Result: A1, A11, A13, A14, A15

        expect(getDataAtCol(0)).toEqual(['A1', 'A11', 'A13', 'A14', 'A15']);
        expect(getData().length).toBe(5);
      });

      it('should not display columns when every row have been removed (row header enabled, column header disabled)', async() => {
        handsontable({
          data: createSpreadsheetData(5, 5),
          rowHeaders: true,
          colHeaders: false,
        });

        await alter('remove_row', 0, 5);

        expect(countCols()).toBe(0);
        expect(getData()).toEqual([]);
        expect($('.ht_master .htCore tbody th').length).toBe(0);
        expect($('.ht_master .htCore thead th').length).toBe(0);
        expect($('.ht_master .htCore .cornerHeader').length).toBe(0);
      });

      it('should display columns when every row have been removed (row header disabled, column header enabled)', async() => {
        handsontable({
          data: createSpreadsheetData(5, 5),
          rowHeaders: false,
          colHeaders: true,
        });

        await alter('remove_row', 0, 5);

        expect(countCols()).toBe(5);
        expect(getData()).toEqual([]);
        expect($('.ht_master .htCore td').length).toBe(0);
        expect($('.ht_master .htCore tbody th').length).toBe(0);
        expect($('.ht_master .htCore thead th').length).toBe(5);
        expect($('.ht_master .htCore .cornerHeader').length).toBe(0);
      });

      it('should display columns when every row have been removed (both headers disabled)', async() => {
        handsontable({
          data: createSpreadsheetData(5, 5),
          rowHeaders: false,
          colHeaders: false,
        });

        await alter('remove_row', 0, 5);

        expect(countCols()).toBe(0);
        expect(getData()).toEqual([]);
        expect($('.ht_master .htCore td').length).toBe(0);
        expect($('.ht_master .htCore tbody th').length).toBe(0);
        expect($('.ht_master .htCore thead th').length).toBe(0);
        expect($('.ht_master .htCore .cornerHeader').length).toBe(0);
      });

      it('should not display columns when every row have been removed (both headers enabled)', async() => {
        handsontable({
          data: createSpreadsheetData(5, 5),
          rowHeaders: true,
          colHeaders: true,
        });

        await alter('remove_row', 0, 5);

        expect(countCols()).toBe(5);
        expect(getData()).toEqual([]);
        expect($('.ht_master .htCore td').length).toBe(0);
        expect($('.ht_master .htCore tbody th').length).toBe(0);
        expect($('.ht_master .htCore thead th').length).toBe(6); // 5 + corner
        expect($('.ht_master .htCore .cornerHeader').length).toBe(1); // Corner visible.
      });

      it('should not display columns when every row have been removed and just `columns` property is defined', async() => {
        handsontable({
          data: arrayOfNestedObjects(),
          columns: [
            { data: 'id' },
            { data: 'name.first' }
          ]
        });

        await alter('remove_row', 0, 5);

        expect(countCols()).toBe(2);
        expect(getData()).toEqual([]);
        expect($('.ht_master .htCore td').length).toBe(0);
        expect($('.ht_master .htCore tbody th').length).toBe(0);
        expect($('.ht_master .htCore thead th').length).toBe(0);
        expect($('.ht_master .htCore .cornerHeader').length).toBe(0);
      });

      it('should display columns when every row have been removed and `columns` property is defined with `title` for column header', async() => {
        handsontable({
          data: arrayOfNestedObjects(),
          columns: [
            { data: 'id', title: 'ID' },
            { data: 'name.first', title: 'First name' }
          ]
        });

        await alter('remove_row', 0, 5);

        expect(countCols()).toBe(2);
        expect(getData()).toEqual([]);
        expect($('.ht_master .htCore td').length).toBe(0);
        expect($('.ht_master .htCore tbody th').length).toBe(0);
        expect($('.ht_master .htCore thead th').length).toBe(2);
        expect($('.ht_master .htCore .cornerHeader').length).toBe(0);
      });

      it('should display columns when every row have been removed and `dataSchema` property is defined and column headers are defined', async() => {
        handsontable({
          data: arrayOfNestedObjects(),
          dataSchema: {
            id: null,
            name: { first: null, last: null }
          },
          colHeaders: true
        });

        await alter('remove_row', 0, 5);

        expect(countCols()).toBe(3);
        expect(getData()).toEqual([]);
        expect($('.ht_master .htCore td').length).toBe(0);
        expect($('.ht_master .htCore tbody th').length).toBe(0);
        expect($('.ht_master .htCore thead th').length).toBe(3);
        expect($('.ht_master .htCore .cornerHeader').length).toBe(0);
      });
    });

    it('should remove row', async() => {
      handsontable({
        minRows: 5,
        data: arrayOfNestedObjects(),
        columns: [
          { data: 'id' },
          { data: 'name.first' }
        ]
      });
      await alter('remove_row', 1);

      expect(getDataAtCell(1, 1)).toEqual('Joan'); // Joan should be moved up
      expect(getData().length).toEqual(5); // new row should be added by keepEmptyRows
    });

    it('should not remove row if amount is zero', async() => {
      handsontable({
        data: arrayOfNestedObjects(),
        columns: [
          { data: 'id' },
          { data: 'name.first' }
        ],
      });
      const countedRows = countRows();

      await alter('remove_row', 1, 0);

      expect(countRows()).toBe(countedRows);
    });

    describe('when the passed index does not exist', () => {
      it('should not remove any row when the index is negative', async() => {
        handsontable({
          data: createSpreadsheetData(10, 5),
        });

        await alter('remove_row', -2, 1);

        expect(getDataAtCol(0)).toEqual(['A1', 'A2', 'A3', 'A4', 'A5', 'A6', 'A7', 'A8', 'A9', 'A10']);
        expect(countRows()).toBe(10);
      });

      it('should not remove any row when the index equals the number of rows', async() => {
        handsontable({
          data: createSpreadsheetData(10, 5),
        });

        await alter('remove_row', 10, 1);

        expect(getDataAtCol(0)).toEqual(['A1', 'A2', 'A3', 'A4', 'A5', 'A6', 'A7', 'A8', 'A9', 'A10']);
        expect(countRows()).toBe(10);
      });

      it('should not remove any row when the index is past the last row', async() => {
        handsontable({
          data: createSpreadsheetData(10, 5),
        });

        await alter('remove_row', 12, 10);

        expect(getDataAtCol(0)).toEqual(['A1', 'A2', 'A3', 'A4', 'A5', 'A6', 'A7', 'A8', 'A9', 'A10']);
        expect(countRows()).toBe(10);
      });

      it('should remove only the groups that exist when index groups are passed', async() => {
        handsontable({
          data: createSpreadsheetData(10, 5),
        });

        await alter('remove_row', [[1, 1], [20, 1]]);

        // Only the first group points at an existing row, so only `A2` is removed.
        expect(getDataAtCol(0)).toEqual(['A1', 'A3', 'A4', 'A5', 'A6', 'A7', 'A8', 'A9', 'A10']);
        expect(countRows()).toBe(9);
      });

      it('should remove the existing part of a group that starts above the first row', async() => {
        handsontable({
          data: createSpreadsheetData(10, 5),
        });

        // The groups overlap, so they are merged into one that starts at -2 and spans rows
        // -2, -1, 0 and 1. Only rows 0 and 1 exist, so only `A1` and `A2` are removed.
        await alter('remove_row', [[-2, 4], [1, 1]]);

        expect(getDataAtCol(0)).toEqual(['A3', 'A4', 'A5', 'A6', 'A7', 'A8', 'A9', 'A10']);
        expect(countRows()).toBe(8);
      });

      it('should not fire the remove hooks when the grid has no rows', async() => {
        const beforeRemoveRow = jasmine.createSpy('beforeRemoveRow');
        const afterRemoveRow = jasmine.createSpy('afterRemoveRow');

        handsontable({
          data: [],
          startCols: 5,
          minRows: 0,
          minSpareRows: 0,
          beforeRemoveRow,
          afterRemoveRow,
        });

        // Clipping the part above the first row leaves an amount to remove, but there is no row
        // to remove it from, so nothing runs.
        await alter('remove_row', -2, 4);

        expect(beforeRemoveRow).not.toHaveBeenCalled();
        expect(afterRemoveRow).not.toHaveBeenCalled();
        expect(countRows()).toBe(0);
      });

      it('should remove the existing part of a group that runs past the last row', async() => {
        handsontable({
          data: createSpreadsheetData(10, 5),
        });

        // Merged into one group spanning rows 8 to 13; rows 10 and up do not exist.
        await alter('remove_row', [[8, 2], [9, 5]]);

        expect(getDataAtCol(0)).toEqual(['A1', 'A2', 'A3', 'A4', 'A5', 'A6', 'A7', 'A8']);
        expect(countRows()).toBe(8);
      });
    });

    it('should fire beforeRemoveRow event before removing row', async() => {
      const onBeforeRemoveRow = jasmine.createSpy('onBeforeRemoveRow');

      handsontable({
        data: arrayOfNestedObjects(),
        columns: [
          { data: 'id' },
          { data: 'name.first' }
        ],
        beforeRemoveRow: onBeforeRemoveRow,
      });
      await alter('remove_row', 2, 1, 'customSource');

      expect(onBeforeRemoveRow).toHaveBeenCalledWith(countRows(), 1, [2], 'customSource');
    });

    it('should not remove row if removing has been canceled by beforeRemoveRow event handler', async() => {
      const onBeforeRemoveRow = jasmine.createSpy('onBeforeRemoveRow');

      onBeforeRemoveRow.and.callFake(() => false);

      handsontable({
        data: arrayOfNestedObjects(),
        columns: [
          { data: 'id' },
          { data: 'name.first' }
        ],
        beforeRemoveRow: onBeforeRemoveRow
      });

      expect(countRows()).toEqual(3);

      await alter('remove_row');

      expect(countRows()).toEqual(3);
    });

    it('should not remove cell meta objects if removing has been canceled by beforeRemoveRow event handler', async() => {
      handsontable({
        beforeRemoveRow: () => false,
      });

      await setCellMeta(2, 0, '_test', 'foo');

      await alter('remove_row', 1, 1);

      expect(getCellMeta(0, 0)._test).toBeUndefined();
      expect(getCellMeta(1, 0)._test).toBeUndefined();
      expect(getCellMeta(2, 0)._test).toBe('foo');
      expect(getCellMeta(3, 0)._test).toBeUndefined();
      expect(getCellMeta(4, 0)._test).toBeUndefined();
    });

    it('should not remove rows below minRows', async() => {
      handsontable({
        startRows: 5,
        minRows: 4
      });
      await alter('remove_row', 1);
      await alter('remove_row', 1);
      await alter('remove_row', 1);

      expect(countRows()).toEqual(4);
    });

    it('should not remove cols below minCols', async() => {
      handsontable({
        startCols: 5,
        minCols: 4
      });
      await alter('remove_col', 1);
      await alter('remove_col', 1);
      await alter('remove_col', 1);

      expect(countCols()).toEqual(4);
    });

    it('should remove one row if amount parameter is empty', async() => {
      handsontable({
        data: [
          ['a1', 'a2', 'a3'],
          ['b1', 'b2', 'b3'],
          ['c1', 'c2', 'c3'],
          ['d1', 'd2', 'd3'],
          ['e1', 'e2', 'e3']
        ]
      });
      await alter('remove_row', 1);

      expect(countRows()).toEqual(4);
      expect(spec().$container.find('.ht_master tr:eq(0) td:eq(0)').html()).toEqual('a1');
      expect(spec().$container.find('.ht_master tr:eq(1) td:eq(1)').html()).toEqual('c2');
    });

    it('should remove as many rows as given in the amount parameter', async() => {
      handsontable({
        data: [
          ['a1', 'a2', 'a3'],
          ['b1', 'b2', 'b3'],
          ['c1', 'c2', 'c3'],
          ['d1', 'd2', 'd3'],
          ['e1', 'e2', 'e3']
        ]
      });
      await alter('remove_row', 1, 3);

      expect(countRows()).toEqual(2);
      expect(spec().$container.find('.ht_master tr:eq(0) td:eq(0)').html()).toEqual('a1');
      expect(spec().$container.find('.ht_master tr:eq(1) td:eq(1)').html()).toEqual('e2');
    });

    it('should not remove more rows that exist', async() => {
      handsontable({
        data: [
          ['a1', 'a2', 'a3'],
          ['b1', 'b2', 'b3'],
          ['c1', 'c2', 'c3'],
          ['d1', 'd2', 'd3'],
          ['e1', 'e2', 'e3']
        ]
      });
      await alter('remove_row', 1, 10);

      expect(countRows()).toEqual(1);
      expect(getHtCore().find('tr:last td:last').html()).toEqual('a3');
    });

    it('should remove one row from end if no parameters are given', async() => {
      handsontable({
        data: [
          ['a1', 'a2', 'a3'],
          ['b1', 'b2', 'b3'],
          ['c1', 'c2', 'c3'],
          ['d1', 'd2', 'd3'],
          ['e1', 'e2', 'e3']
        ]
      });
      await alter('remove_row');

      expect(countRows()).toEqual(4);
      expect(getHtCore().find('tr:last td:eq(0)').html()).toEqual('d1');
    });

    it('should remove amount of rows from end if index parameter is not given', async() => {
      handsontable({
        data: [
          ['a1', 'a2', 'a3'],
          ['b1', 'b2', 'b3'],
          ['c1', 'c2', 'c3'],
          ['d1', 'd2', 'd3'],
          ['e1', 'e2', 'e3']
        ]
      });
      await alter('remove_row', null, 3);

      expect(countRows()).toEqual(2);
      expect(getHtCore().find('tr:last td:eq(0)').html()).toEqual('b1');
    });

    it('should remove rows from table with fixedRows', async() => {
      handsontable({
        data: [
          ['a1', 'a2', 'a3'],
          ['b1', 'b2', 'b3']
        ],
        fixedRowsTop: 1,
        minSpareRows: 0
      });

      await alter('remove_row', 1);

      expect(countRows()).toEqual(1);

    });

    it('should remove all rows from table with fixedRows', async() => {
      handsontable({
        data: [
          ['a1', 'a2', 'a3'],
          ['b1', 'b2', 'b3']
        ],
        fixedRowsTop: 1,
        minSpareRows: 0
      });

      await alter('remove_row', 1);
      // The second row is gone, so the last one left is at index 0.
      await alter('remove_row', 0);

      expect(countRows()).toEqual(0);

    });

    it('should remove row\'s cellProperties', async() => {
      handsontable({
        startCols: 1,
        startRows: 3
      });

      getCellMeta(0, 0).someValue = [0, 0];
      getCellMeta(1, 0).someValue = [1, 0];
      getCellMeta(2, 0).someValue = [2, 0];

      await alter('remove_row', 0);

      expect(getCellMeta(0, 0).someValue).toEqual([1, 0]);
      expect(getCellMeta(1, 0).someValue).toEqual([2, 0]);
    });

    it('should fire callback on remove row', async() => {
      let outputBefore;
      let outputAfter;

      handsontable({
        minRows: 5,
        data: arrayOfNestedObjects(),
        columns: [
          { data: 'id' },
          { data: 'name.first' }
        ],
        beforeRemoveRow(index, amount, removedRows, source) {
          outputBefore = [index, amount, removedRows, source];
        },
        afterRemoveRow(index, amount, removedRows, source) {
          outputAfter = [index, amount, removedRows, source];
        }
      });
      await alter('remove_row', 1, 2, 'customSource');

      expect(outputBefore).toEqual([1, 2, [1, 2], 'customSource']);
      expect(outputAfter).toEqual([1, 2, [1, 2], 'customSource']);
    });

    it('should decrement the number of fixed rows, if a fix row is removed', async() => {
      handsontable({
        startCols: 1,
        startRows: 3,
        fixedRowsTop: 4
      });

      await alter('remove_row', 1, 1);

      expect(getSettings().fixedRowsTop).toEqual(3);

      await alter('remove_row', 1, 2);

      expect(getSettings().fixedRowsTop).toEqual(1);
    });

    it('should decrement the number of bottom fixed rows, if a bottom fixed row is removed', async() => {
      handsontable({
        startCols: 1,
        startRows: 5,
        fixedRowsBottom: 2,
      });

      await alter('remove_row', 4, 1);

      expect(getSettings().fixedRowsBottom).toEqual(1);

      await alter('remove_row', 3, 1);

      expect(getSettings().fixedRowsBottom).toEqual(0);
    });

    it('should not decrement the number of bottom fixed rows, if the removed row is above them', async() => {
      handsontable({
        startCols: 1,
        startRows: 5,
        fixedRowsBottom: 1,
      });

      await alter('remove_row', 3, 1);

      expect(getSettings().fixedRowsBottom).toEqual(1);
    });

    it('should not decrement the number of bottom fixed rows, if a range of rows above them is removed', async() => {
      handsontable({
        startCols: 1,
        startRows: 8,
        fixedRowsBottom: 2,
      });

      await alter('remove_row', 1, 3);

      expect(getSettings().fixedRowsBottom).toEqual(2);
    });

    it('should decrement the number of bottom fixed rows only by the number of removed fixed rows', async() => {
      handsontable({
        startCols: 1,
        startRows: 6,
        fixedRowsBottom: 2,
      });

      // Removes rows 3, 4 and 5 - only rows 4 and 5 belong to the bottom fixed rows.
      await alter('remove_row', 3, 3);

      expect(getSettings().fixedRowsBottom).toEqual(0);
    });

    it('should decrement the number of bottom fixed rows when the rows are removed from the end', async() => {
      handsontable({
        startCols: 1,
        startRows: 6,
        fixedRowsBottom: 2,
      });

      // With no index passed the last two rows (4 and 5) are removed - both are bottom fixed rows.
      await alter('remove_row', undefined, 2);

      expect(countRows()).toEqual(4);
      expect(getSettings().fixedRowsBottom).toEqual(0);
    });

    it('should decrement the number of bottom fixed rows only by the fixed rows removed from the end', async() => {
      handsontable({
        startCols: 1,
        startRows: 6,
        fixedRowsBottom: 1,
      });

      // With no index passed the last three rows (3, 4 and 5) are removed - only row 5 is a bottom fixed row.
      await alter('remove_row', undefined, 3);

      expect(countRows()).toEqual(3);
      expect(getSettings().fixedRowsBottom).toEqual(0);
    });

    it('should decrement the number of bottom fixed rows only by the fixed rows within a straddling range', async() => {
      handsontable({
        startCols: 1,
        startRows: 6,
        fixedRowsBottom: 3,
      });

      // Removes rows 2 and 3 - only row 3 belongs to the bottom fixed rows (rows 3, 4 and 5).
      await alter('remove_row', 2, 2);

      expect(getSettings().fixedRowsBottom).toEqual(2);
    });

    it('should decrement the number of bottom fixed rows by one when only the topmost fixed row is removed', async() => {
      handsontable({
        startCols: 1,
        startRows: 6,
        fixedRowsBottom: 3,
      });

      // Row 3 is the first of the three bottom fixed rows (rows 3, 4 and 5).
      await alter('remove_row', 3, 1);

      expect(getSettings().fixedRowsBottom).toEqual(2);
    });

    it('should shift the cell meta according to the new row layout', async() => {
      handsontable({
        startCols: 3,
        startRows: 4
      });

      await setCellMeta(2, 1, 'className', 'test');
      await alter('remove_row', 1, 1);

      expect(getCellMeta(1, 1).className).toEqual('test');
    });

    it('should shift the cell meta according to the new rows (>1) layout', async() => {
      handsontable({
        startCols: 3,
        startRows: 4
      });

      await setCellMeta(2, 1, 'className', 'test');
      await alter('remove_row', 0, 2);

      expect(getCellMeta(0, 1).className).toEqual('test');
    });

    it('should cooperate with the `beforeRemoveRow` changing list of the removed rows properly', async() => {
      const afterRemoveRow = jasmine.createSpy('afterRemoveRow');
      let hookArgumentsBefore;
      let hookArgumentsAfter;

      handsontable({
        data: createSpreadsheetData(10, 5),
        beforeRemoveRow(index, amount, physicalRows) {
          hookArgumentsBefore = [index, amount, [...physicalRows]];

          physicalRows.length = 0;
          physicalRows.push(0, 1, 2, 3);

          hookArgumentsAfter = [index, amount, [...physicalRows]];
        },
        afterRemoveRow
      });

      await alter('remove_row', 5, 2);

      expect(getData()).toEqual([
        ['A5', 'B5', 'C5', 'D5', 'E5'],
        ['A6', 'B6', 'C6', 'D6', 'E6'],
        ['A7', 'B7', 'C7', 'D7', 'E7'],
        ['A8', 'B8', 'C8', 'D8', 'E8'],
        ['A9', 'B9', 'C9', 'D9', 'E9'],
        ['A10', 'B10', 'C10', 'D10', 'E10'],
      ]);
      expect(hookArgumentsBefore).toEqual([5, 2, [5, 6]]);
      expect(hookArgumentsAfter).toEqual([5, 2, [0, 1, 2, 3]]);
      expect(afterRemoveRow).toHaveBeenCalledWith(5, 4, [0, 1, 2, 3]);
    });
  });
});
