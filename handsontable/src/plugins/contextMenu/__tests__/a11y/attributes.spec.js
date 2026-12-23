describe('a11y DOM attributes (ARIA tags)', () => {
  const id = 'testContainer';

  const filterElementsByAttribute = (rootElement, elementSelector, attributeName, attributeValue, negation = false) => {
    const valFn = (typeof attributeValue === 'function' ? attributeValue : null);

    return [...rootElement.querySelectorAll(elementSelector || '*')].filter((el) => {
      attributeValue = (valFn ? valFn(el) : attributeValue);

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

  it('should assign the `role=menu` attribute to the root element of the context menu', async() => {
    handsontable({
      contextMenu: true
    });

    await contextMenu();

    await waitForNextAnimationFrames(4);

    expect(getPlugin('contextMenu').menu.container.getAttribute('role')).toEqual('menu');
  });

  it('should assign the `role=menuitem` attribute to all the options of the context menu except of the `Read only` option', async() => {
    handsontable({
      contextMenu: true
    });

    await contextMenu();

    const cMenu = getPlugin('contextMenu').menu;
    const separators = cMenu.container.querySelectorAll('li.htSeparator');

    expect(separators.length).toBeGreaterThan(0);
    expect(filterElementsByAttribute(
      cMenu.container,
      'li',
      'role',
      'menuitem'
    ).length).toEqual(cMenu.getDrawnItems().length - 1 - separators.length);
  });

  it('should expose the separators of the context menu as unnamed `role=separator` items', async() => {
    handsontable({
      contextMenu: true
    });

    await contextMenu();

    const separators = [...getPlugin('contextMenu').menu.container.querySelectorAll('li.htSeparator')];

    expect(separators.length).toBeGreaterThan(0);
    expect(separators.map(td => td.getAttribute('role'))).toEqual(separators.map(() => 'separator'));
    expect(separators.filter(td => td.hasAttribute('aria-label') || td.hasAttribute('tabindex'))).toEqual([]);
  });

  it('should assign the `role=menuitem` attribute to all the options of the Alignment submenu', async() => {
    handsontable({
      contextMenu: ['alignment']
    });

    await openContextSubmenuOption('Alignment');
    await waitForNextAnimationFrames(19);

    const cMenu = getPlugin('contextMenu').menu.hotSubMenus.alignment;

    expect(filterElementsByAttribute(
      cMenu.container,
      'li',
      'role',
      'menuitem'
    ).length).toBe(7);
  });

  it('should assign the `role=menucheckboxitem` to the `Read only` option of the context menu', async() => {
    handsontable({
      contextMenu: true
    });

    await contextMenu();

    const cMenu = getPlugin('contextMenu').menu;

    const menuItemCheckboxes = filterElementsByAttribute(
      cMenu.container,
      'li',
      'role',
      'menuitemcheckbox'
    );

    expect(menuItemCheckboxes.length).toEqual(1);
    expect(menuItemCheckboxes[0].ariaLabel).toBe('Read only');
  });

  it('selected and deselected `menuitemcheckboxes` change aria-label and aria-checked values accordingly', async() => {
    handsontable({
      contextMenu: true
    });

    await contextMenu();
    await selectContextMenuOption('Read only');
    await waitForNextAnimationFrames(4);
    await contextMenu();

    {
      const readOnlyElement = $(getPlugin('contextMenu').menu.container).find('li:contains(Read only)');

      expect(readOnlyElement.attr('aria-checked')).toEqual('true');
      expect(readOnlyElement.attr('aria-label')).toEqual('Read only');
    }

    await contextMenu();
    await selectContextMenuOption('Read only');
    await waitForNextAnimationFrames(4);
    await contextMenu();

    {
      const readOnlyElement = $(getPlugin('contextMenu').menu.container).find('li:contains(Read only)');

      expect(readOnlyElement.attr('aria-checked')).toEqual('false');
      expect(readOnlyElement.attr('aria-label')).toEqual('Read only');
    }
  });

  it('should assign the `aria-label` attribute to all the options of the context menu', async() => {
    handsontable({
      contextMenu: true
    });

    await contextMenu();

    const cMenu = getPlugin('contextMenu').menu;

    await waitForNextAnimationFrames(19);

    const separators = cMenu.container.querySelectorAll('li.htSeparator');
    const ariaLabelledCells = [...cMenu.container.querySelectorAll('li')]
      .filter(el => el.hasAttribute('aria-label'));

    expect(separators.length).toBeGreaterThan(0);
    expect(ariaLabelledCells.length).toBe(cMenu.getDrawnItems().length - separators.length);

    expect(cMenu.getItemElement(0).getAttribute('aria-label')).toBe('Insert row above');
  });

  it('should assign the `tabindex` attribute to all the options of the context menu', async() => {
    handsontable({
      contextMenu: true
    });

    await contextMenu();

    const cMenu = getPlugin('contextMenu').menu;

    expect(filterElementsByAttribute(
      cMenu.container,
      'li',
      'tabindex',
      '-1',
    ).length).toBe(12); // Every item but the separators, disabled ones (Undo, Redo) included.
  });

  it('should assign the `aria-disabled` attribute to all the disabled options of the context menu', async() => {
    handsontable({
      contextMenu: true
    });

    await contextMenu();

    const cMenu = getPlugin('contextMenu').menu;

    // Undo and Redo options
    expect(cMenu.getItemElement(9).getAttribute('aria-disabled')).toEqual('true');
    expect(cMenu.getItemElement(10).getAttribute('aria-disabled')).toEqual('true');
  });

  it('should assign the `aria-expanded` attribute to all the expandable options of the context menu and set it to' +
    ' either `true` of `false`, depending on their state (via mouse movement)', async() => {
    handsontable({
      contextMenu: true
    });

    await contextMenu();

    const cMenu = getPlugin('contextMenu').menu;

    expect(filterElementsByAttribute(
      cMenu.container,
      'li',
      'aria-expanded',
      'false'
    ).length).toEqual(1);

    const $expandableItem = $(cMenu.getItemElement(14));
    const $unExpandableItem = $(cMenu.getItemElement(16));

    expect($expandableItem.get(0).getAttribute('aria-expanded')).toEqual('false');

    $expandableItem.simulate('mouseover');

    // Waits for the expansion rather than for a fixed 19 frames, which was about one frame of
    // margin over the 300ms open delay and went negative on a display faster than 60Hz.
    await waitUntil(() => $expandableItem.get(0).getAttribute('aria-expanded') === 'true');

    expect($expandableItem.get(0).getAttribute('aria-expanded')).toEqual('true');

    $unExpandableItem.simulate('mouseover');

    // Closing a sub-menu now waits the same 300ms opening does (DEV-2861), so this waits for the
    // collapse itself rather than for a fixed number of frames. The requirement is unchanged:
    // resting on an item with no sub-menu must still collapse the expanded one, and this times out
    // if it never does.
    await waitUntil(() => $expandableItem.get(0).getAttribute('aria-expanded') === 'false');

    expect($expandableItem.get(0).getAttribute('aria-expanded')).toEqual('false');
  });

  it('should assign the `aria-expanded` attribute to all the expandable options of the context menu and set it to' +
    ' either `true` of `false`, depending on their state (via keyboard navigation)', async() => {
    handsontable({
      contextMenu: ['remove_row', 'alignment']
    });

    await contextMenu();

    const cMenu = getPlugin('contextMenu').menu;

    expect(filterElementsByAttribute(
      cMenu.container,
      'li',
      'aria-expanded',
      'false'
    ).length).toBe(1);

    const $unExpandableItem = $(cMenu.getItemElement(0));
    const $expandableItem = $(cMenu.getItemElement(1));

    await keyDownUp('arrowdown');
    await keyDownUp('arrowright');

    expect($unExpandableItem.get(0).hasAttribute('aria-expanded')).toBe(false);

    await keyDownUp('arrowdown');

    expect($expandableItem.get(0).getAttribute('aria-expanded')).toBe('false');

    await keyDownUp('arrowright');

    expect($expandableItem.get(0).getAttribute('aria-expanded')).toBe('true');

    await keyDownUp('arrowleft');

    expect($expandableItem.get(0).getAttribute('aria-expanded')).toBe('false');
  });
});
