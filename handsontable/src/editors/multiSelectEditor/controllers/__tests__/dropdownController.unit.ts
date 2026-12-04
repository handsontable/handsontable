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
  });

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
