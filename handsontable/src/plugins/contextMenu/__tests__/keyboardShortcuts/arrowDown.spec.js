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

  describe('"ArrowDown"', () => {
    it('should move the menu item selection to the first item when there was no selection', async() => {
      handsontable({
        contextMenu: generateRandomContextMenuItems(200),
      });

      await contextMenu();

      await keyDownUp('arrowdown');

      expect(getPlugin('contextMenu').menu.getSelectedItem().name).toBe('Test item 1');
    });

    it('should move the menu item selection to the first item and scroll the viewport', async() => {
      handsontable({
        contextMenu: generateRandomContextMenuItems(200),
      });

      await contextMenu();
      await scrollWindowTo(0, 1000);
      await keyDownUp('arrowdown');

      expect(getPlugin('contextMenu').menu.getSelectedItem().name).toBe('Test item 1');

      // After the plugin scrolls the viewport, the first item should be
      // visible at (or near) the top. The exact scrollY depends on the menu
      // container's top padding which is theme-dependent, so assert that the
      // first item is within the viewport instead of hardcoding a pixel.
      const firstItemRect = $('.htContextMenu:visible')
        .find('.ht-menu__list > li').not('.htSeparator')[0]
        .getBoundingClientRect();

      expect(window.scrollY).toBeLessThan(1000); // scrolled from initial 1000
      expect(firstItemRect.top).toBeGreaterThanOrEqual(0);
      expect(firstItemRect.top).toBeLessThan(firstItemRect.height);
    });

    it('should move the menu item selection to the next item (stopping on `disabled` items, which stay reachable)', async() => {
      handsontable({
        contextMenu: generateRandomContextMenuItems(5, (i, item) => {
          if (i % 2) {
            item.disabled = true;
          }

          return item;
        }),
      });

      await contextMenu();
      await keyDownUp('arrowdown');

      expect(getPlugin('contextMenu').menu.getSelectedItem().name).toBe('Test item 1');

      await keyDownUp('arrowdown');

      expect(getPlugin('contextMenu').menu.getSelectedItem().name).toBe('Test item 2');

      await keyDownUp('arrowdown');

      expect(getPlugin('contextMenu').menu.getSelectedItem().name).toBe('Test item 3');

      await keyDownUp('arrowdown');

      expect(getPlugin('contextMenu').menu.getSelectedItem().name).toBe('Test item 4');
    });

    it('should move the menu item selection to the next item (skipping `disableSelection` items)', async() => {
      handsontable({
        contextMenu: generateRandomContextMenuItems(5, (i, item) => {
          if (i % 2) {
            item.disableSelection = true;
          }

          return item;
        }),
      });

      await contextMenu();
      await keyDownUp('arrowdown');

      expect(getPlugin('contextMenu').menu.getSelectedItem().name).toBe('Test item 1');

      await keyDownUp('arrowdown');

      expect(getPlugin('contextMenu').menu.getSelectedItem().name).toBe('Test item 3');

      await keyDownUp('arrowdown');

      expect(getPlugin('contextMenu').menu.getSelectedItem().name).toBe('Test item 5');

      await keyDownUp('arrowdown');

      expect(getPlugin('contextMenu').menu.getSelectedItem().name).toBe('Test item 1');
    });

    it('should move the menu item selection to the next item (skipping separators)', async() => {
      handsontable({
        contextMenu: generateRandomContextMenuItems(5, (i, item) => {
          if (i % 2) {
            item.name = Handsontable.plugins.ContextMenu.SEPARATOR.name;
          }

          return item;
        }),
      });

      await contextMenu();
      await keyDownUp('arrowdown');

      expect(getPlugin('contextMenu').menu.getSelectedItem().name).toBe('Test item 1');

      await keyDownUp('arrowdown');

      expect(getPlugin('contextMenu').menu.getSelectedItem().name).toBe('Test item 3');

      await keyDownUp('arrowdown');

      expect(getPlugin('contextMenu').menu.getSelectedItem().name).toBe('Test item 5');

      await keyDownUp('arrowdown');

      expect(getPlugin('contextMenu').menu.getSelectedItem().name).toBe('Test item 1');
    });

    it('should move the menu item selection to the next item (skipping hidden items)', async() => {
      handsontable({
        contextMenu: generateRandomContextMenuItems(5, (i, item) => {
          if (i % 2) {
            item.hidden = () => true;
          }

          return item;
        }),
      });

      await contextMenu();
      await keyDownUp('arrowdown');

      expect(getPlugin('contextMenu').menu.getSelectedItem().name).toBe('Test item 1');

      await keyDownUp('arrowdown');

      expect(getPlugin('contextMenu').menu.getSelectedItem().name).toBe('Test item 3');

      await keyDownUp('arrowdown');

      expect(getPlugin('contextMenu').menu.getSelectedItem().name).toBe('Test item 5');

      await keyDownUp('arrowdown');

      expect(getPlugin('contextMenu').menu.getSelectedItem().name).toBe('Test item 1');
    });

    it('should move through the disabled items when only one item is active', async() => {
      handsontable({
        contextMenu: generateRandomContextMenuItems(200, (i, item) => {
          if (i !== 100) {
            item.disabled = true;
          }

          return item;
        }),
      });

      await contextMenu();
      await keyDownUp('arrowdown');

      expect(getPlugin('contextMenu').menu.getSelectedItem().name).toBe('Test item 1');

      await keyDownUp('arrowdown');

      expect(getPlugin('contextMenu').menu.getSelectedItem().name).toBe('Test item 2');
    });

    it('should select a disabled item, announced as disabled, when all items are disabled', async() => {
      handsontable({
        contextMenu: generateRandomContextMenuItems(5, (i, item) => {
          item.disabled = true;

          return item;
        }),
      });

      await contextMenu();
      await keyDownUp('arrowdown');

      const menu = getPlugin('contextMenu').menu;

      expect(menu.getSelectedItem().name).toBe('Test item 1');
      expect(menu.getItemElement(0).getAttribute('aria-disabled')).toBe('true');
    });

    it('should select the first item in the menu, even when external input is focused (#6550)', async() => {
      handsontable({
        contextMenu: true,
        height: 100
      });

      const input = document.createElement('input');

      document.body.appendChild(input);
      await contextMenu();

      const menu = getPlugin('contextMenu').menu;

      expect(menu.getSelectedIndex()).toBe(-1);

      input.focus();
      await keyDownUp('arrowdown');

      expect(menu.getSelectedIndex()).toBe(0);

      document.body.removeChild(input);
    });
  });
});
