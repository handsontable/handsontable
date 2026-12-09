import { DropdownController, type DropdownEntry } from '../dropdownController';

/**
 * Builds a controller on a fresh container, with no theme manager: the search icon then falls back to a
 * plain element.
 *
 * @returns {object} The controller and its container.
 */
function createController(): { controller: DropdownController; container: HTMLDivElement } {
  const container = document.createElement('div');

  document.body.appendChild(container);

  const controller = new DropdownController(container, 'ht_test', {
    rootDocument: document,
    themeManager: undefined,
    getSettings: () => ({ ariaTags: true }),
  } as unknown as ConstructorParameters<typeof DropdownController>[2]);

  return { controller, container };
}

describe('DropdownController item texts', () => {
  afterEach(() => {
    document.body.replaceChildren();
  });

  it('returns the texts of the items the list shows, as their labels read', () => {
    const { controller, container } = createController();
    const entries: DropdownEntry[] = [{ key: 'pl', value: 'Poland' }, { key: 'de', value: 'Germany' }];

    controller.fillDropdown(entries);

    expect(controller.getItemTexts()).toEqual(['Poland', 'Germany']);
    const shownTexts = Array.from(container.querySelectorAll('ul > li')).map(item => item.textContent);

    expect(shownTexts).toEqual(['Poland', 'Germany']);
  });

  it('returns the texts in the order the sort function shows them', () => {
    const { controller } = createController();

    controller.setSourceSortFunction(entries => entries.reverse());
    controller.fillDropdown(['Alpha', 'Alfa', 'Alto']);

    expect(controller.getItemTexts()).toEqual(['Alto', 'Alfa', 'Alpha']);
  });

  it('returns no texts once the items are removed or the controller is reset', () => {
    const { controller } = createController();

    controller.fillDropdown(['Alpha']);
    controller.removeAllDropdownItems();

    expect(controller.getItemTexts()).toEqual([]);

    controller.fillDropdown(['Alpha']);
    controller.reset();

    expect(controller.getItemTexts()).toEqual([]);
  });

  it('returns a copy that keeps the previous texts across the next fill', () => {
    const { controller } = createController();

    controller.fillDropdown(['Alpha', 'Alfa']);

    const previousTexts = controller.getItemTexts();

    previousTexts.push('Changed by the caller');
    controller.fillDropdown(['Alto']);

    expect(previousTexts).toEqual(['Alpha', 'Alfa', 'Changed by the caller']);
    expect(controller.getItemTexts()).toEqual(['Alto']);
  });
});

describe('DropdownController search field texts', () => {
  afterEach(() => {
    document.body.replaceChildren();
  });

  it('names the search field through its label, and leaves an unchanged name alone', () => {
    const { controller, container } = createController();
    const input = container.querySelector<HTMLInputElement>('input.ht-multi-select-editor-search-input')!;
    const label = input.labels![0];

    controller.setSearchInputTexts({ label: 'Search options for A, row 1', placeholder: 'Search...' });

    expect(label.textContent).toBe('Search options for A, row 1');
    expect(input.placeholder).toBe('Search...');

    // VoiceOver reads a focused field again on any write to its name, even of the same text.
    const observer = new MutationObserver(() => {});

    observer.observe(label, { childList: true, characterData: true, subtree: true });

    controller.setSearchInputTexts({ label: 'Search options for A, row 1', placeholder: 'Search...' });

    expect(observer.takeRecords().length).toBe(0);

    controller.setSearchInputTexts({ label: 'Search options for A, row 2', placeholder: 'Search...' });

    expect(observer.takeRecords().length).toBeGreaterThan(0);
    expect(label.textContent).toBe('Search options for A, row 2');

    observer.disconnect();
  });
});

describe('DropdownController "no results" text', () => {
  afterEach(() => {
    document.body.replaceChildren();
  });

  it('keeps the text outside the list, hidden until it is asked for', () => {
    const { controller, container } = createController();
    const element = container.querySelector<HTMLElement>('.ht-multi-select-editor-no-results')!;

    controller.setNoResultsText('No results found');
    controller.fillDropdown([]);

    expect(element.parentElement).toBe(container);
    expect(element.textContent).toBe('No results found');
    expect(element.hidden).toBe(true);
    expect(controller.isNoResultsVisible()).toBe(false);
    expect(container.querySelector('ul')!.children).toHaveLength(0);

    controller.setNoResultsVisibility(true);

    expect(element.hidden).toBe(false);
    expect(controller.isNoResultsVisible()).toBe(true);
  });

  it('hides the text on the next fill and on reset', () => {
    const { controller, container } = createController();
    const element = container.querySelector<HTMLElement>('.ht-multi-select-editor-no-results')!;

    controller.setNoResultsVisibility(true);
    controller.fillDropdown(['Alpha']);

    expect(element.hidden).toBe(true);

    controller.setNoResultsVisibility(true);
    controller.reset();

    expect(element.hidden).toBe(true);
  });
});

describe('DropdownController blocked options', () => {
  afterEach(() => {
    document.body.replaceChildren();
  });

  /**
   * Reads the disabled state of every option's checkbox, in list order.
   *
   * @param {HTMLElement} container The controller's container.
   * @returns {object[]} One entry per option.
   */
  function readOptionStates(container: HTMLElement) {
    return Array.from(container.querySelectorAll<HTMLInputElement>('ul input[type="checkbox"]')).map(input => ({
      value: input.dataset.value,
      legacy: input.dataset.disabled,
      blocked: input.hasAttribute('data-ht-disabled'),
      aria: input.getAttribute('aria-disabled'),
      nativeDisabled: input.disabled,
    }));
  }

  it('blocks the unchecked options as focusable controls, with aria-disabled while ariaTags is on', () => {
    const { controller, container } = createController();

    controller.fillDropdown(['Alpha', 'Alfa', 'Alto'], ['Alpha']);
    controller.disableCheckboxes();

    expect(readOptionStates(container)).toEqual([
      { value: 'Alpha', legacy: 'false', blocked: false, aria: null, nativeDisabled: false },
      { value: 'Alfa', legacy: 'true', blocked: true, aria: 'true', nativeDisabled: false },
      { value: 'Alto', legacy: 'true', blocked: true, aria: 'true', nativeDisabled: false },
    ]);

    controller.enableCheckboxes();

    expect(readOptionStates(container)).toEqual([
      { value: 'Alpha', legacy: 'false', blocked: false, aria: null, nativeDisabled: false },
      { value: 'Alfa', legacy: 'false', blocked: false, aria: null, nativeDisabled: false },
      { value: 'Alto', legacy: 'false', blocked: false, aria: null, nativeDisabled: false },
    ]);
  });

  it('draws the options of a full list blocked, and writes no aria-disabled with ariaTags off', () => {
    const { controller, container } = createController();

    controller.setAriaTags(false);
    controller.disableCheckboxes();
    controller.fillDropdown(['Alpha', 'Alfa'], ['Alpha']);

    expect(readOptionStates(container)).toEqual([
      { value: 'Alpha', legacy: 'false', blocked: false, aria: null, nativeDisabled: false },
      { value: 'Alfa', legacy: 'true', blocked: true, aria: null, nativeDisabled: false },
    ]);
  });

  it('cancels the click on a blocked option, so it is never checked and fires no change', () => {
    const { controller, container } = createController();
    const checked = jest.fn();

    controller.addLocalHook('afterDropdownItemChecked', checked);
    controller.fillDropdown(['Alpha', 'Alfa'], ['Alpha']);
    controller.disableCheckboxes();

    const alfa = container.querySelector<HTMLInputElement>('input[data-value="Alfa"]')!;
    const changes = jest.fn();

    alfa.addEventListener('change', changes);

    // `dispatchEvent()` returns `false` once a listener cancelled the event. Without the cancel, the
    // checkbox would toggle and fire `change`, and only the `change` listener's fallback would revert it.
    const clickBlocked = new MouseEvent('click', { bubbles: true, cancelable: true });

    expect(alfa.dispatchEvent(clickBlocked)).toBe(false);
    expect(clickBlocked.defaultPrevented).toBe(true);
    expect(alfa.checked).toBe(false);
    expect(changes).not.toHaveBeenCalled();
    expect(checked).not.toHaveBeenCalled();

    controller.enableCheckboxes();

    const clickEnabled = new MouseEvent('click', { bubbles: true, cancelable: true });

    expect(alfa.dispatchEvent(clickEnabled)).toBe(true);
    expect(alfa.checked).toBe(true);
    expect(changes).toHaveBeenCalledTimes(1);
    expect(checked).toHaveBeenCalledTimes(1);
  });

  it('marks the row of a blocked option, so the row drops its pointer cursor and hover tint', () => {
    const { controller, container } = createController();
    const rowOf = (value: string) => container
      .querySelector<HTMLInputElement>(`input[data-value="${value}"]`)!.closest('li')!;

    controller.fillDropdown(['Alpha', 'Alfa'], ['Alpha']);
    controller.disableCheckboxes();

    expect(rowOf('Alpha').classList.contains('ht-multi-select-editor-item-disabled')).toBe(false);
    expect(rowOf('Alfa').classList.contains('ht-multi-select-editor-item-disabled')).toBe(true);

    controller.enableCheckboxes();

    expect(rowOf('Alfa').classList.contains('ht-multi-select-editor-item-disabled')).toBe(false);

    // A list drawn while full marks the rows as it builds them.
    controller.disableCheckboxes();
    controller.fillDropdown(['Alpha', 'Alto'], ['Alpha']);

    expect(rowOf('Alto').classList.contains('ht-multi-select-editor-item-disabled')).toBe(true);
  });

  it('reverts a change that checked a blocked option', () => {
    const { controller, container } = createController();
    const checked = jest.fn();

    controller.addLocalHook('afterDropdownItemChecked', checked);
    controller.fillDropdown(['Alpha', 'Alfa'], ['Alpha']);
    controller.disableCheckboxes();

    const alfa = container.querySelector<HTMLInputElement>('input[data-value="Alfa"]')!;

    alfa.checked = true;
    alfa.dispatchEvent(new Event('change'));

    expect(alfa.checked).toBe(false);
    expect(checked).not.toHaveBeenCalled();
  });

  it('ignores a press on the row of a blocked option', () => {
    const { controller, container } = createController();
    const checked = jest.fn();

    controller.addLocalHook('afterDropdownItemChecked', checked);
    controller.fillDropdown(['Alpha', 'Alfa'], ['Alpha']);
    controller.disableCheckboxes();

    const alfa = container.querySelector<HTMLInputElement>('input[data-value="Alfa"]')!;
    const row = alfa.closest('li')!;

    row.click();

    expect(alfa.checked).toBe(false);
    expect(checked).not.toHaveBeenCalled();

    controller.enableCheckboxes();
    row.click();

    expect(alfa.checked).toBe(true);
    expect(checked).toHaveBeenCalledTimes(1);
  });

  it('removes the click guard with the option', () => {
    const { controller, container } = createController();

    controller.fillDropdown(['Alpha', 'Alfa'], ['Alpha']);
    controller.disableCheckboxes();

    const alfa = container.querySelector<HTMLInputElement>('input[data-value="Alfa"]')!;

    controller.removeAllDropdownItems();
    // With no listener left, the detached checkbox toggles like any other.
    alfa.click();

    expect(alfa.checked).toBe(true);
  });
});
