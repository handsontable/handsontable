describe('ContextMenu keyboard shortcut', () => {
  beforeEach(function() {
    this.$container = $('<div id="testContainer"></div>').appendTo('body');
  });

  afterEach(function() {
    if (this.$container) {
      destroy();
      this.$container.remove();
    }
  });

  /**
   * Tells whether a menu item is drawn whole inside the window's viewport.
   *
   * @param {number} index The index of the item.
   * @returns {boolean}
   */
  function isItemFullyInViewport(index) {
    const rect = getPlugin('contextMenu').menu.getItemElement(index).getBoundingClientRect();

    return rect.top >= -0.5 && rect.bottom <= document.documentElement.clientHeight + 0.5;
  }

  describe('"PageDown"', () => {
    it('should move the menu item selection to the last item that is visible in the browser viewport ' +
       'when there is no initial selection', async() => {
      handsontable({
        contextMenu: generateRandomContextMenuItems(200),
      });

      await contextMenu();
      await keyDownUp('pagedown');

      expect(getPlugin('contextMenu').menu.getSelectedItem().name).toBe('Test item 200');
      // check if the viewport is scrolled to the bottom
      expect(document.documentElement.scrollHeight)
        .toBe(window.scrollY + document.documentElement.clientHeight);
    });

    it('should move the menu item selection to the last item when the menu fits within the browser viewport ' +
       'and there is initial selection', async() => {
      handsontable({
        contextMenu: generateRandomContextMenuItems(10),
      });

      await contextMenu();
      getPlugin('contextMenu').menu.getNavigator().toFirstItem();
      await keyDownUp('pagedown');

      expect(getPlugin('contextMenu').menu.getSelectedIndex()).toBe(9);
      expect(getPlugin('contextMenu').menu.getSelectedItem().name).toBe('Test item 10');
    });

    it('should move the menu item selection down by the count of visible items in the browser viewport', async() => {
      handsontable({
        contextMenu: generateRandomContextMenuItems(200),
      });

      await contextMenu();
      getPlugin('contextMenu').menu.getNavigator().toFirstItem();
      await keyDownUp('pagedown');

      const menu = getPlugin('contextMenu').menu;
      let previousIndex = 0;

      for (let page = 0; page < 4; page++) {
        const index = menu.getSelectedIndex();

        // The current item lands on the bottom edge of the window, and the window
        // scrolls to it when it was out of view.
        expect(isItemFullyInViewport(index)).toBe(true);
        expect(isItemFullyInViewport(index + 1)).toBe(false);
        expect(Math.abs(index - previousIndex)).toBeGreaterThan(1);
        expect(menu.getSelectedItem().name).toBe(`Test item ${index + 1}`);

        previousIndex = index;
        await keyDownUp('pagedown');
      }
    });
  });
});
