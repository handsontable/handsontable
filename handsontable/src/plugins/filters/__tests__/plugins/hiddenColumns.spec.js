describe('Filters UI cooperation with HiddenColumn', () => {
  beforeEach(function() {
    this.$container = $('<div id="testContainer"></div>').appendTo('body');
  });

  afterEach(function() {
    if (this.$container) {
      destroy();
      this.$container.remove();
    }
  });

  it('should display proper values after opening dropdown menu', async() => {
    handsontable({
      data: createSpreadsheetData(5, 5),
      dropdownMenu: true,
      filters: true,
      hiddenColumns: {
        columns: [0],
      },
      colHeaders: true,
      rowHeaders: true
    });

    await dropdownMenu(0);

    await waitForNextAnimationFrames(2);

    const elements = $(byValueBoxRootElement()).find('label').toArray();
    const text = elements.map(element => $(element).text());

    expect(text).toEqual(['B1', 'B2', 'B3', 'B4', 'B5']);

    await openDropdownByConditionMenu();
    await selectDropdownByConditionMenuOption('Begins with');

    await waitForNextAnimationFrames(2);

    // Begins with 'b'
    document.activeElement.value = 'b';
    await keyUp('b');
    $(dropdownMenuRootElement().querySelector('.htUIButton.htUIButtonOK input')).simulate('click');

    expect(spec().$container.find('.ht_master th:eq(1)').hasClass('htFiltersActive')).toEqual(true);
  });
});
