import {
  cancelOwnedElementsRebuild,
  hasCellChangedSinceAnnounced,
  readCellAnnouncementSignature,
  rebuildAccessibilityObject,
  rebuildOwnedElements,
  rememberAnnouncedCell,
} from '../a11y';
import { setBrowserMeta } from '../browser';

/**
 * Builds a gridcell TD.
 *
 * @param {string} html The inner HTML.
 * @returns {HTMLTableCellElement}
 */
function createCell(html = ''): HTMLTableCellElement {
  const TD = document.createElement('td');

  TD.setAttribute('role', 'gridcell');
  TD.innerHTML = html;

  return TD;
}

describe('rebuildAccessibilityObject', () => {
  it('removes the role and writes the same one back, so the browser builds a new accessibility object', () => {
    const TD = createCell();
    const observer = new MutationObserver(() => {});

    observer.observe(TD, { attributes: true, attributeFilter: ['role'] });
    rebuildAccessibilityObject(TD);

    // Both writes land as separate attribute mutations on the element.
    expect(observer.takeRecords().map(record => record.attributeName)).toEqual(['role', 'role']);
    expect(TD.getAttribute('role')).toBe('gridcell');
    observer.disconnect();
  });

  it('keeps a role a renderer chose, not the gridcell default', () => {
    const TD = createCell();

    TD.setAttribute('role', 'checkbox');
    rebuildAccessibilityObject(TD);

    expect(TD.getAttribute('role')).toBe('checkbox');
  });

  it('writes nothing for an element with no role (ariaTags: false)', () => {
    const TD = document.createElement('td');
    const observer = new MutationObserver(() => {});

    observer.observe(TD, { attributes: true });
    rebuildAccessibilityObject(TD);

    expect(observer.takeRecords()).toEqual([]);
    expect(TD.hasAttribute('role')).toBe(false);
    observer.disconnect();
  });
});

// What Safari and every other WebKit browser report.
const WEBKIT_META = {
  userAgent: 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) '
    + 'Version/26.5 Safari/605.1.15',
  vendor: 'Apple Computer, Inc.',
};

/**
 * Collects the frame callbacks so a test runs them one frame at a time.
 *
 * @returns {{ runFrame: () => void, restore: () => void }}
 */
function captureFrames(): { runFrame: () => void, restore: () => void } {
  let queued: FrameRequestCallback[] = [];
  const spy = jest.spyOn(window, 'requestAnimationFrame').mockImplementation((callback) => {
    queued.push(callback);

    return queued.length;
  });

  return {
    runFrame() {
      const callbacks = queued;

      queued = [];
      callbacks.forEach(callback => callback(0));
    },
    restore() {
      spy.mockRestore();
    },
  };
}

/**
 * Builds a row that owns a cell of another table, both attached to the document.
 *
 * @returns {{ row: HTMLTableRowElement, owned: HTMLTableCellElement, cleanUp: () => void }}
 */
function createOwningRow(): { row: HTMLTableRowElement, owned: HTMLTableCellElement, cleanUp: () => void } {
  const container = document.createElement('div');

  container.innerHTML = '<table><tbody><tr><th id="owned-header" role="rowheader">1</th></tr></tbody></table>'
    + '<table><tbody><tr role="row" aria-owns="owned-header own-cell"><td id="own-cell" role="gridcell">A1</td>'
    + '</tr></tbody></table>';
  document.body.appendChild(container);

  return {
    row: container.querySelector('tr[aria-owns]') as HTMLTableRowElement,
    owned: container.querySelector('#owned-header') as HTMLTableCellElement,
    cleanUp: () => container.remove(),
  };
}

describe('rebuildOwnedElements', () => {
  beforeEach(() => {
    setBrowserMeta(WEBKIT_META);
  });

  afterEach(() => {
    setBrowserMeta();
  });

  it('takes the list off in the next frame and writes it back in the frame after', () => {
    const frames = captureFrames();
    const { row, cleanUp } = createOwningRow();

    rebuildOwnedElements(row);

    expect(row.getAttribute('aria-owns')).toBe('owned-header own-cell');

    frames.runFrame();

    expect(row.hasAttribute('aria-owns')).toBe(false);

    frames.runFrame();

    expect(row.getAttribute('aria-owns')).toBe('owned-header own-cell');
    frames.restore();
    cleanUp();
  });

  it('keeps a list written in between, and schedules one rebuild per element at a time', () => {
    const frames = captureFrames();
    const { row, cleanUp } = createOwningRow();

    rebuildOwnedElements(row);
    rebuildOwnedElements(row);
    frames.runFrame();
    row.setAttribute('aria-owns', 'own-cell');
    frames.runFrame();

    expect(row.getAttribute('aria-owns')).toBe('own-cell');
    expect(window.requestAnimationFrame).toHaveBeenCalledTimes(2);
    frames.restore();
    cleanUp();
  });

  it('leaves the list alone outside WebKit, which keeps the order', () => {
    const frames = captureFrames();
    const { row, cleanUp } = createOwningRow();

    setBrowserMeta({ userAgent: 'Mozilla/5.0 Firefox/150.0', vendor: '' });
    rebuildOwnedElements(row);

    expect(window.requestAnimationFrame).not.toHaveBeenCalled();
    frames.restore();
    cleanUp();
  });

  it('leaves a list its writer dropped in between dropped', () => {
    const frames = captureFrames();
    const { row, cleanUp } = createOwningRow();

    rebuildOwnedElements(row);
    frames.runFrame();
    cancelOwnedElementsRebuild(row);
    frames.runFrame();

    expect(row.hasAttribute('aria-owns')).toBe(false);
    frames.restore();
    cleanUp();
  });
});

describe('rebuildAccessibilityObject of an owned element', () => {
  beforeEach(() => {
    setBrowserMeta(WEBKIT_META);
  });

  afterEach(() => {
    setBrowserMeta();
  });

  it('rebuilds the list of the row that owns it', () => {
    const frames = captureFrames();
    const { row, owned, cleanUp } = createOwningRow();

    rebuildAccessibilityObject(owned);
    frames.runFrame();

    expect(row.hasAttribute('aria-owns')).toBe(false);

    frames.runFrame();

    expect(row.getAttribute('aria-owns')).toBe('owned-header own-cell');
    frames.restore();
    cleanUp();
  });

  it('rebuilds the list of the row whose own cell it is', () => {
    const frames = captureFrames();
    const { row, cleanUp } = createOwningRow();

    rebuildAccessibilityObject(row.querySelector('td')!);
    frames.runFrame();

    expect(row.hasAttribute('aria-owns')).toBe(false);

    frames.runFrame();

    expect(row.getAttribute('aria-owns')).toBe('owned-header own-cell');
    frames.restore();
    cleanUp();
  });

  it('schedules nothing outside WebKit, where the focus path rebuilds a cell on every arrow key', () => {
    const frames = captureFrames();
    const { owned, cleanUp } = createOwningRow();

    setBrowserMeta({ userAgent: 'Mozilla/5.0 Chrome/140.0.0.0 Safari/537.36', vendor: 'Google Inc.' });
    rebuildAccessibilityObject(owned);

    expect(window.requestAnimationFrame).not.toHaveBeenCalled();
    frames.restore();
    cleanUp();
  });

  it('finds the owner of an element whose id holds a quote and a backslash', () => {
    const frames = captureFrames();
    const { row, owned, cleanUp } = createOwningRow();
    const id = 'owned"header\\1';

    owned.id = id;
    row.setAttribute('aria-owns', `${id} own-cell`);
    rebuildAccessibilityObject(owned);
    frames.runFrame();

    expect(row.hasAttribute('aria-owns')).toBe(false);

    frames.runFrame();

    expect(row.getAttribute('aria-owns')).toBe(`${id} own-cell`);
    frames.restore();
    cleanUp();
  });

  it.each([
    ['a line feed', '\n'],
    ['a carriage return', '\r'],
    ['a form feed', '\f'],
  ])('does not throw for an element whose id holds %s, which ends a CSS string', (_, lineBreak) => {
    const frames = captureFrames();
    const { owned, cleanUp } = createOwningRow();

    owned.id = `owned${lineBreak}header`;

    expect(() => rebuildAccessibilityObject(owned)).not.toThrow();
    frames.restore();
    cleanUp();
  });

  it('schedules nothing for an element no row owns', () => {
    const frames = captureFrames();
    const TD = createCell();

    TD.id = 'free-cell';
    document.body.appendChild(TD);
    rebuildAccessibilityObject(TD);

    expect(window.requestAnimationFrame).not.toHaveBeenCalled();
    frames.restore();
    TD.remove();
  });
});

describe('readCellAnnouncementSignature', () => {
  it('is the same for a cell that shows the same thing at the same coordinates', () => {
    expect(readCellAnnouncementSignature(createCell('a')))
      .toBe(readCellAnnouncementSignature(createCell('a')));
  });

  it('changes with the text and with the column the cell sits in', () => {
    const base = createCell('a');

    base.setAttribute('aria-colindex', '2');

    const moved = createCell('a');

    moved.setAttribute('aria-colindex', '4');

    expect(readCellAnnouncementSignature(createCell('b'))).not.toBe(readCellAnnouncementSignature(createCell('a')));
    expect(readCellAnnouncementSignature(moved)).not.toBe(readCellAnnouncementSignature(base));
  });

  it('changes with the checked state of a checkbox, which is a property and not markup', () => {
    const TD = createCell('<input type="checkbox">');
    const unchecked = readCellAnnouncementSignature(TD);

    (TD.firstChild as HTMLInputElement).checked = true;

    expect(readCellAnnouncementSignature(TD)).not.toBe(unchecked);
  });

  it('changes with the value of a text field inside the cell', () => {
    const TD = createCell('<input type="text">');
    const empty = readCellAnnouncementSignature(TD);

    (TD.firstChild as HTMLInputElement).value = 'typed';

    expect(readCellAnnouncementSignature(TD)).not.toBe(empty);
  });

  it('changes with an ARIA state the renderer sets, such as aria-checked', () => {
    const TD = createCell('x');
    const before = readCellAnnouncementSignature(TD);

    TD.setAttribute('aria-checked', 'true');

    expect(readCellAnnouncementSignature(TD)).not.toBe(before);
  });

  it('ignores aria-selected, which the selection writes and which is not a change of the cell', () => {
    const TD = createCell('x');
    const before = readCellAnnouncementSignature(TD);

    TD.setAttribute('aria-selected', 'true');

    expect(readCellAnnouncementSignature(TD)).toBe(before);
  });

  it('does not depend on the order the attributes were written in', () => {
    const first = createCell('x');
    const second = createCell('x');

    first.setAttribute('aria-checked', 'true');
    first.setAttribute('aria-readonly', 'true');
    second.setAttribute('aria-readonly', 'true');
    second.setAttribute('aria-checked', 'true');

    expect(readCellAnnouncementSignature(first)).toBe(readCellAnnouncementSignature(second));
  });
});

describe('hasCellChangedSinceAnnounced', () => {
  it('does not report a cell it has no record of, and records it', () => {
    const TD = createCell('a');

    expect(hasCellChangedSinceAnnounced(TD, 1, 1)).toBe(false);

    TD.innerHTML = 'b';

    expect(hasCellChangedSinceAnnounced(TD, 1, 1)).toBe(true);
  });

  it('reports a change of what the cell shows since the cell took the focus', () => {
    const TD = createCell('a');

    rememberAnnouncedCell(TD, 1, 1);
    TD.innerHTML = 'b';

    expect(hasCellChangedSinceAnnounced(TD, 1, 1)).toBe(true);
  });

  it('reports a checkbox that was toggled before the paint', () => {
    const TD = createCell('<input type="checkbox">');

    rememberAnnouncedCell(TD, 1, 1);
    (TD.firstChild as HTMLInputElement).checked = true;

    expect(hasCellChangedSinceAnnounced(TD, 1, 1)).toBe(true);
  });

  it('reports the same element drawn for another row or column, which is what a jump to a new row does', () => {
    const TD = createCell('a');

    rememberAnnouncedCell(TD, 1, 1);

    expect(hasCellChangedSinceAnnounced(TD, 199, 1)).toBe(true);

    expect(hasCellChangedSinceAnnounced(TD, 199, 3)).toBe(true);
  });

  it('reports a change once: the next paint of the same state is quiet', () => {
    const TD = createCell('a');

    rememberAnnouncedCell(TD, 1, 1);
    TD.innerHTML = 'b';
    hasCellChangedSinceAnnounced(TD, 1, 1);

    expect(hasCellChangedSinceAnnounced(TD, 1, 1)).toBe(false);
  });

  it('stays quiet for a cell that shows the same thing in the same place', () => {
    const TD = createCell('a');

    rememberAnnouncedCell(TD, 1, 1);

    expect(hasCellChangedSinceAnnounced(TD, 1, 1)).toBe(false);
  });

  it('keeps one cell: the focus moving to another element replaces the record', () => {
    const first = createCell('a');
    const second = createCell('b');

    rememberAnnouncedCell(first, 1, 1);
    rememberAnnouncedCell(second, 2, 2);
    first.innerHTML = 'changed';

    expect(hasCellChangedSinceAnnounced(first, 1, 1)).toBe(false);
  });

  it('keeps the record of the same element when asked to', () => {
    const TD = createCell('a');

    rememberAnnouncedCell(TD, 1, 1);
    TD.innerHTML = 'b';
    rememberAnnouncedCell(TD, 1, 1, true);

    expect(hasCellChangedSinceAnnounced(TD, 1, 1)).toBe(true);
  });
});
