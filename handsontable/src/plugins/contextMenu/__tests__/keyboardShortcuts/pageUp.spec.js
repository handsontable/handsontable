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

  describe('"PageUp"', () => {
    it('should move the menu item selection to the first item that is visible in the browser viewport ' +
       'when there is no initial selection', async() => {
      handsontable({
        contextMenu: generateRandomContextMenuItems(200),
      });

      await contextMenu();
      await scrollWindowTo(0, 1000);
      await keyDownUp('pageup');

      expect(getPlugin('contextMenu').menu.getSelectedItem().name).toBe('Test item 1');

      // After the plugin scrolls the viewport, the first item should be
      // visible at the top. The exact scrollY depends on the menu container's
      // top padding which is theme-dependent, so assert that the first item
      // is within the viewport instead of hardcoding a pixel value.
      const firstItemRect = $('.htContextMenu:visible')
        .find('.ht-menu__list > li').not('.htSeparator')[0]
        .getBoundingClientRect();

      expect(window.scrollY).toBeLessThan(1000);
      expect(firstItemRect.top).toBeGreaterThanOrEqual(0);
      expect(firstItemRect.top).toBeLessThan(firstItemRect.height);
    });

    it('should move the menu item selection to the first item when the menu fits within the browser viewport' +
       'and there is initial selection', async() => {
      handsontable({
        contextMenu: generateRandomContextMenuItems(10),
      });

      await contextMenu();
      getPlugin('contextMenu').menu.getNavigator().toLastItem();
      await keyDownUp('pageup');

      expect(getPlugin('contextMenu').menu.getSelectedIndex()).toBe(0);
      expect(getPlugin('contextMenu').menu.getSelectedItem().name).toBe('Test item 1');
    });

    it('should move the menu item selection up by the count of visible items in the browser viewport', async() => {
      handsontable({
        contextMenu: generateRandomContextMenuItems(200),
      });

      await contextMenu();

      getPlugin('contextMenu').menu.getNavigator().toLastItem();

      await scrollWindowTo(0, document.documentElement.scrollHeight);
      await keyDownUp('pageup');

      const menu = getPlugin('contextMenu').menu;
      let previousIndex = 199;

      for (let page = 0; page < 4; page++) {
        const index = menu.getSelectedIndex();

        // The current item lands on the top edge of the window, and the window
        // scrolls to it when it was out of view.
        expect(isItemFullyInViewport(index)).toBe(true);
        expect(isItemFullyInViewport(index - 1)).toBe(false);
        expect(Math.abs(index - previousIndex)).toBeGreaterThan(1);
        expect(menu.getSelectedItem().name).toBe(`Test item ${index + 1}`);

        previousIndex = index;
        await keyDownUp('pageup');
      }
    });
  });
});
