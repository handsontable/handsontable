import {
  decoratePendingCell,
  undecoratePendingCell,
  PENDING_CELL_CLASS_NAME,
  MARKER_CLASS_NAME,
  PREVIOUS_CLASS_NAME,
  PREVIOUS_MESSAGE_CLASS_NAME,
  TEXT_LIKE_RENDERER_TYPES,
} from '../decoration';
import { CELL_CLIP_CLASS } from '../../../helpers/dom/element';
import { LINE_CLAMP_WRAPPER_CLASS_NAME } from '../../../renderers/baseRenderer/textTruncation';
import {
  applyCellDescription,
  beginCellDescription,
} from '../../../utils/cellDescription/cellDescription';

function createCell(text = '170.00', className = 'htRight htNumeric') {
  const td = document.createElement('td');

  td.className = className;
  td.appendChild(document.createTextNode(text));
  document.body.appendChild(td);

  return td;
}

const plain = { description: 'unsaved change', previousText: null, previousMessage: '', ariaTags: false };
const withPrevious = { ...plain, previousText: '165.00', previousMessage: 'changed from 165.00' };

describe('decoratePendingCell', () => {
  afterEach(() => {
    document.body.textContent = '';
  });

  it('adds the class without dropping the classes a renderer set', () => {
    const td = createCell();

    decoratePendingCell(td, plain);

    expect([...td.classList]).toEqual(['htRight', 'htNumeric', PENDING_CELL_CLASS_NAME]);
  });

  it('adds an aria-hidden marker and no old value when previousText is null', () => {
    const td = createCell();

    decoratePendingCell(td, plain);

    const marker = td.querySelector(`.${MARKER_CLASS_NAME}`);

    expect(marker.getAttribute('aria-hidden')).toBe('true');
    expect(marker.textContent).toBe('');
    expect(td.querySelector(`.${PREVIOUS_CLASS_NAME}`)).toBeNull();
    expect(td.querySelector(`.${PREVIOUS_MESSAGE_CLASS_NAME}`)).toBeNull();
    expect(td.textContent).toBe('170.00');
  });

  it('puts the old value, crossed out and aria-hidden, before the new one, and the message after it', () => {
    const td = createCell();

    decoratePendingCell(td, withPrevious);

    const del = td.firstChild;

    expect(del.tagName).toBe('DEL');
    expect(del.className).toBe(PREVIOUS_CLASS_NAME);
    expect(del.textContent).toBe('165.00');
    expect(del.getAttribute('aria-hidden')).toBe('true');
    // The old value is the only content of its element, so the stylesheet can cut it with an ellipsis
    // (`display: inline-block` and a `max-width`) and leave the new value whole.
    expect(del.childNodes.length).toBe(1);
    expect(del.nextSibling.nodeType).toBe(Node.TEXT_NODE);
    expect(del.nextSibling.textContent).toBe('170.00');
    // A leading space keeps the message apart from the value for a reader that reads the cell as one run.
    expect(td.querySelector(`.${PREVIOUS_MESSAGE_CLASS_NAME}`).textContent).toBe(' changed from 165.00');
    expect(td.querySelector(`.${PREVIOUS_MESSAGE_CLASS_NAME}`).hasAttribute('aria-hidden')).toBe(false);
  });

  it('shows nothing for an empty old value', () => {
    const td = createCell();

    decoratePendingCell(td, { ...plain, previousText: '', previousMessage: 'changed from ' });

    expect(td.querySelector(`.${PREVIOUS_CLASS_NAME}`)).toBeNull();
    expect(td.querySelector(`.${PREVIOUS_MESSAGE_CLASS_NAME}`)).toBeNull();
    expect(td.querySelector(`.${MARKER_CLASS_NAME}`)).not.toBeNull();
  });

  it('puts the old value inside the clip wrapper of a cell with an exact row height', () => {
    const td = document.createElement('td');
    const clip = document.createElement('div');

    clip.className = CELL_CLIP_CLASS;
    clip.appendChild(document.createTextNode('170.00'));
    td.appendChild(clip);
    document.body.appendChild(td);

    decoratePendingCell(td, withPrevious);

    expect(clip.firstChild.tagName).toBe('DEL');
    expect(clip.firstChild.nextSibling.textContent).toBe('170.00');
  });

  it('puts the old value inside the line clamp wrapper', () => {
    const td = document.createElement('td');
    const wrapper = document.createElement('div');

    wrapper.className = LINE_CLAMP_WRAPPER_CLASS_NAME;
    wrapper.appendChild(document.createTextNode('long text'));
    td.appendChild(wrapper);
    document.body.appendChild(td);

    decoratePendingCell(td, { ...plain, previousText: 'old', previousMessage: 'changed from old' });

    expect(wrapper.firstChild.tagName).toBe('DEL');
    expect(wrapper.firstChild.textContent).toBe('old');
  });

  it('builds no markup from the old value', () => {
    const td = createCell();

    decoratePendingCell(td, { ...plain, previousText: '<b>x</b>', previousMessage: 'changed from <b>x</b>' });

    expect(td.querySelector('b')).toBeNull();
    expect(td.querySelector(`.${PREVIOUS_CLASS_NAME}`).textContent).toBe('<b>x</b>');
    expect(td.querySelector(`.${PREVIOUS_MESSAGE_CLASS_NAME}`).textContent).toBe(' changed from <b>x</b>');
  });

  it('adds the description part with ariaTags on, and none with ariaTags off', () => {
    const described = createCell();
    const silent = createCell();

    const host = { guid: 'ht_test', rootElement: document.createElement('div'), rootDocument: document };
    const descriptionOf = (td) => {
      const id = td.getAttribute('aria-describedby');

      return id ? host.rootElement.querySelector(`[id="${id}"]`).textContent : null;
    };

    document.body.appendChild(host.rootElement);
    beginCellDescription(described);
    beginCellDescription(silent);
    decoratePendingCell(described, { ...plain, ariaTags: true });
    decoratePendingCell(silent, plain);
    applyCellDescription(host, described, true);
    applyCellDescription(host, silent, true);

    expect(descriptionOf(described)).toBe('unsaved change');
    expect(descriptionOf(silent)).toBeNull();
  });
});

describe('undecoratePendingCell', () => {
  afterEach(() => {
    document.body.textContent = '';
  });

  it('removes the plugin elements of a recycled cell and leaves the rest', () => {
    const td = createCell();
    const own = document.createElement('span');

    own.className = 'rendererOwn';
    td.appendChild(own);
    decoratePendingCell(td, withPrevious);

    undecoratePendingCell(td);

    expect(td.querySelector(`.${MARKER_CLASS_NAME}`)).toBeNull();
    expect(td.querySelector(`.${PREVIOUS_CLASS_NAME}`)).toBeNull();
    expect(td.querySelector(`.${PREVIOUS_MESSAGE_CLASS_NAME}`)).toBeNull();
    expect(td.querySelector('.rendererOwn')).not.toBeNull();
    expect(td.textContent).toBe('170.00');
    expect(td.hasAttribute('data-ht-pending')).toBe(false);
  });

  it('removes the elements the engine moved into the clip wrapper', () => {
    const td = createCell();

    decoratePendingCell(td, withPrevious);

    // An exact row height folds every child of the cell into the clip wrapper after the paint.
    const clip = document.createElement('div');

    clip.className = CELL_CLIP_CLASS;
    [...td.childNodes].forEach(node => clip.appendChild(node));
    td.appendChild(clip);

    undecoratePendingCell(td);

    expect(clip.textContent).toBe('170.00');
    expect(clip.children.length).toBe(0);
  });

  it('does nothing to a cell it never decorated', () => {
    const td = createCell();
    const before = td.outerHTML;

    undecoratePendingCell(td);

    expect(td.outerHTML).toBe(before);
  });
});

describe('TEXT_LIKE_RENDERER_TYPES', () => {
  it('lists the renderers that write one text node, and none that build their own DOM', () => {
    expect([...TEXT_LIKE_RENDERER_TYPES].sort()).toEqual([
      'date', 'intl-date', 'intl-datetime', 'intl-time', 'numeric', 'text', 'time',
    ]);
  });
});
