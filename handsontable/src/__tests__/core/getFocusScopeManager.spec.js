describe('Core.getFocusScopeManager', () => {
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

  it('should return the focus scope manager instance', async() => {
    handsontable({});

    expect(getFocusScopeManager()).toBeDefined();
    expect(getFocusScopeManager().registerScope).toBeDefined();
    expect(getFocusScopeManager().unregisterScope).toBeDefined();
    expect(getFocusScopeManager().activateScope).toBeDefined();
    expect(getFocusScopeManager().deactivateScope).toBeDefined();
    expect(getFocusScopeManager().getActiveScopeId).toBeDefined();
  });

  it('should throw an error if the method is called on a non-root instance', async() => {
    handsontable({
      columns: [{ type: 'handsontable', handsontable: { data: [['a']] } }],
    });

    await selectCell(0, 0);
    await keyDownUp('enter');

    // The list of the `handsontable` editor is a grid the editor builds, not a root instance.
    const listHot = getActiveEditor().htEditor;

    expect(() => {
      listHot.getFocusScopeManager();
    }).toThrowError('The FocusScopeManager is only available for the main Handsontable instance.');
  });
});
