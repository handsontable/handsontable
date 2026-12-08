describe('a11y DOM attributes (ARIA tags)', () => {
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

  it('should draw `Select All` and `Select none` as native buttons, with no role on them or their wrappers', async() => {
    handsontable({
      colHeaders: true,
      filters: true,
      dropdownMenu: true,
    });

    await dropdownMenu(0);

    expect(document.querySelector('.htUISelectAll button').type).toEqual('button');
    expect(document.querySelector('.htUIClearAll button').type).toEqual('button');
    expect(document.querySelector('.htUISelectAll button').hasAttribute('role')).toBe(false);
    expect(document.querySelector('.htUIClearAll button').hasAttribute('role')).toBe(false);
    expect(document.querySelector('.htUISelectAll').hasAttribute('role')).toBe(false);
    expect(document.querySelector('.htUIClearAll').hasAttribute('role')).toBe(false);
  });
});
