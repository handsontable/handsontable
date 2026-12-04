describe('header-related a11y config', () => {
  const id = 'testContainer';

  const filterElementsByAttribute = (rootElement, elementSelector, attributeName, attributeValue, negation = false) => {
    return [...rootElement.querySelectorAll(elementSelector || '*')].filter((el) => {
      return [...el.getAttributeNames()].filter(
        (attr) => {
          return negation ?
            (attr !== attributeName || el.getAttribute(attr) !== attributeValue) :
            (attr === attributeName && el.getAttribute(attr) === attributeValue);
        }
      ).length > 0;
    });
  };

  beforeEach(function() {
    this.$container = $(`<div id="${id}"></div>`).appendTo('body');
  });

  afterEach(function() {
    if (this.$container) {
      destroy();
      this.$container.remove();
    }
  });

  describe('DOM structure', () => {
    describe('headers', () => {
      it('should have the `tabindex=-1` attribute set', async() => {
        handsontable({
          data: createSpreadsheetData(50, 50),
          rowHeaders: true,
          colHeaders: true,
          fixedRowsTop: 2,
          fixedRowsBottom: 2,
          fixedColumnsStart: 2,
          viewportRowRenderingOffset: Infinity,
          viewportColumnRenderingOffset: Infinity
        });

        const countElementsWithTabindex = (overlay) => {
          return filterElementsByAttribute(
            overlay.get(0),
            'th',
            'tabindex',
            '-1'
          ).length;
        };

        expect(countElementsWithTabindex(getMaster())).toBe(101);

        expect(countElementsWithTabindex(getInlineStartClone())).toBe(53);

        expect(countElementsWithTabindex(getTopClone())).toBe(53);

        expect(countElementsWithTabindex(getTopInlineStartClone())).toBe(5);

        expect(countElementsWithTabindex(getBottomInlineStartClone())).toBe(2);

        expect(countElementsWithTabindex(getBottomClone())).toBe(2);
      });

      describe('row headers', () => {
        it('should add the `role=rowheader` aria tag to every row headers in the table', async() => {
          handsontable({
            data: createSpreadsheetData(50, 15),
            rowHeaders: true,
            colHeaders: true,
            fixedRowsTop: 2,
            fixedRowsBottom: 2,
            fixedColumnsStart: 2,
            viewportRowRenderingOffset: Infinity,
            viewportColumnRenderingOffset: Infinity
          });

          const countElementsWithAriaRowHeader = (overlay) => {
            return filterElementsByAttribute(
              overlay.get(0),
              'tbody th',
              'role',
              'rowheader'
            ).length;
          };

          expect(countElementsWithAriaRowHeader(getMaster())).toBe(50);

          expect(countElementsWithAriaRowHeader(getInlineStartClone())).toBe(50);

          expect(countElementsWithAriaRowHeader(getTopClone())).toBe(2);

          expect(countElementsWithAriaRowHeader(getTopInlineStartClone())).toBe(2);

          expect(countElementsWithAriaRowHeader(getBottomInlineStartClone())).toBe(2);

          expect(countElementsWithAriaRowHeader(getBottomClone())).toBe(2);
        });

        it('should add the `scope=row` aria tag to every row headers in the table', async() => {
          handsontable({
            data: createSpreadsheetData(50, 15),
            rowHeaders: true,
            colHeaders: true,
            fixedRowsTop: 2,
            fixedRowsBottom: 2,
            fixedColumnsStart: 2,
            viewportRowRenderingOffset: Infinity,
            viewportColumnRenderingOffset: Infinity
          });

          const countElementsWithAriaScopeRow = (overlay) => {
            return filterElementsByAttribute(
              overlay.get(0),
              'tbody th',
              'scope',
              'row'
            ).length;
          };

          expect(countElementsWithAriaScopeRow(getMaster())).toBe(50);

          expect(countElementsWithAriaScopeRow(getInlineStartClone())).toBe(50);

          expect(countElementsWithAriaScopeRow(getTopClone())).toBe(2);

          expect(countElementsWithAriaScopeRow(getTopInlineStartClone())).toBe(2);

          expect(countElementsWithAriaScopeRow(getBottomInlineStartClone())).toBe(2);

          expect(countElementsWithAriaScopeRow(getBottomClone())).toBe(2);
        });
      });

      describe('column headers', () => {
        it('should add the `role=columnheader` aria tag to every row headers in the table (except the corner header)', async() => {
          handsontable({
            data: createSpreadsheetData(50, 50),
            rowHeaders: true,
            colHeaders: true,
            fixedRowsTop: 2,
            fixedRowsBottom: 2,
            fixedColumnsStart: 2,
            viewportRowRenderingOffset: Infinity,
            viewportColumnRenderingOffset: Infinity
          });

          const countElementsWithAriaColumnHeader = (overlay) => {
            return filterElementsByAttribute(
              overlay.get(0),
              'thead th',
              'role',
              'columnheader'
            ).length;
          };

          expect(countElementsWithAriaColumnHeader(getMaster())).toBe(50);
          expect(countElementsWithAriaColumnHeader(getInlineStartClone())).toBe(2);
          expect(countElementsWithAriaColumnHeader(getTopClone())).toBe(50);
          expect(countElementsWithAriaColumnHeader(getTopInlineStartClone())).toBe(2);
        });

        it('should add the `scope=col` aria tag to every row headers in the table', async() => {
          handsontable({
            data: createSpreadsheetData(50, 50),
            rowHeaders: true,
            colHeaders: true,
            fixedRowsTop: 2,
            fixedRowsBottom: 2,
            fixedColumnsStart: 2,
            viewportRowRenderingOffset: Infinity,
            viewportColumnRenderingOffset: Infinity
          });

          const countElementsWithAriaScopeCol = (overlay) => {
            return filterElementsByAttribute(
              overlay.get(0),
              'thead th',
              'scope',
              'col'
            ).length;
          };

          expect(countElementsWithAriaScopeCol(getMaster())).toBe(50);

          expect(countElementsWithAriaScopeCol(getInlineStartClone())).toBe(2);

          expect(countElementsWithAriaScopeCol(getTopClone())).toBe(50);

          expect(countElementsWithAriaScopeCol(getTopInlineStartClone())).toBe(2);
        });
      });

      describe('corner headers', () => {
        // handsontable/dev-handsontable#1602
        // handsontable/dev-handsontable#1574
        it('should add `role=gridcell` and no `aria-label` to the corner headers', async() => {
          handsontable({
            data: createSpreadsheetData(50, 15),
            rowHeaders: true,
            colHeaders: true,
            fixedRowsTop: 2,
            fixedRowsBottom: 2,
            fixedColumnsStart: 2,
            viewportRowRenderingOffset: Infinity,
            viewportColumnRenderingOffset: Infinity
          });

          expect(
            getTopInlineStartClone().get(0).querySelector('thead th:first-of-type').getAttribute('role')
          ).toBe('gridcell');
          expect(
            getTopInlineStartClone().get(0).querySelector('thead th:first-of-type').getAttribute('aria-label')
          ).toBeNull();

          expect(
            getMaster().get(0).querySelector('thead th:first-of-type').getAttribute('role')
          ).toBe('gridcell');
          expect(
            getMaster().get(0).querySelector('thead th:first-of-type').getAttribute('aria-label')
          ).toBeNull();

          expect(
            getInlineStartClone().get(0).querySelector('thead th:first-of-type').getAttribute('role')
          ).toBe('gridcell');
          expect(
            getInlineStartClone().get(0).querySelector('thead th:first-of-type').getAttribute('aria-label')
          ).toBeNull();

          expect(
            getTopClone().get(0).querySelector('thead th:first-of-type').getAttribute('role')
          ).toBe('gridcell');
          expect(
            getTopClone().get(0).querySelector('thead th:first-of-type').getAttribute('aria-label')
          ).toBeNull();
        });
      });
    });
  });

  describe('column header id ownership (`aria-describedby` target) (DEV-29)', () => {
    it('should stamp each column header id on exactly one overlay - frozen columns on the inline-start' +
      ' overlay, the rest on the master', async() => {
      handsontable({
        data: createSpreadsheetData(10, 5),
        colHeaders: ['ID', 'Name', 'Position', 'Country', 'Score'],
        rowHeaders: true,
        fixedColumnsStart: 2,
      });

      // The id a data cell points at (`aria-describedby`). A header can carry another id: the one the head
      // row lists it by (`aria-owns`), which every exposed header of the top clone has.
      const COLUMN_HEADER_ID = 'thead th[id*="-colheader-"]';
      const idHeaderTexts = overlay =>
        [...overlay.get(0).querySelectorAll(COLUMN_HEADER_ID)].map(th => th.textContent);

      // The master owns the scrolling columns; the inline-start overlay owns the frozen ones.
      expect(idHeaderTexts(getMaster())).toEqual(['Position', 'Country', 'Score']);
      expect(idHeaderTexts(getInlineStartClone())).toEqual(['ID', 'Name']);

      // The sticky clones and corner are duplicate copies and must carry no such id.
      expect(getTopClone().get(0).querySelectorAll(COLUMN_HEADER_ID).length).toBe(0);
      expect(getTopInlineStartClone().get(0).querySelectorAll(COLUMN_HEADER_ID).length).toBe(0);

      // Every stamped id is unique in the document.
      [...document.querySelectorAll('thead th[id]')].forEach((th) => {
        expect(document.querySelectorAll(`[id="${th.getAttribute('id')}"]`).length).toBe(1);
      });
    });

    it('should not stamp an id on the corner header', async() => {
      handsontable({
        data: createSpreadsheetData(5, 5),
        colHeaders: true,
        rowHeaders: true,
      });

      const corner = getMaster().get(0).querySelector('thead th:first-of-type');

      expect(corner.getAttribute('role')).toBe('gridcell');
      expect(corner.hasAttribute('aria-label')).toBe(false);
      expect(corner.hasAttribute('id')).toBe(false);
    });
  });
});
