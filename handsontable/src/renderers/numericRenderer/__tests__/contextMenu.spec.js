describe('NumericRenderer with ContextMenu', () => {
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

  it('should change class name from default `htRight` to `htLeft` after set align in contextMenu', async() => {
    handsontable({
      startRows: 1,
      startCols: 1,
      contextMenu: ['alignment'],
      cells() {
        return {
          type: 'numeric',
          numericFormat: { style: 'currency', currency: 'USD', minimumFractionDigits: 2, maximumFractionDigits: 2 }
        };
      },
      height: 100
    });

    await setDataAtCell(0, 0, '1000');
    await selectCell(0, 0);

    await contextMenu();

    expect(getMenuItemLabels()).toEqual(['Alignment']);

    const menu = $(getMenuItemByLabel('Alignment'));

    menu.simulate('mouseover');

    await waitUntil(() => getMenuItemLabels(document.querySelector('.htContextMenuSub_Alignment')).length > 0);

    const subMenuRoot = document.querySelector('.htContextMenuSub_Alignment');

    expect(getMenuItemLabels(subMenuRoot).slice(0, 4)).toEqual(['Left', 'Center', 'Right', 'Justify']);
    expect(getMenuItemState('Left', subMenuRoot).disabled).toBe(false);

    const contextSubMenu = $(getMenuItemByLabel('Left', subMenuRoot));

    contextSubMenu.simulate('mousedown');
    contextSubMenu.simulate('mouseup');

    expect($('.handsontable.ht_master .htLeft:not(.htRight)').length).toBe(1);
  });
});
