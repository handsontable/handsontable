import {
  decoratePendingCell,
  undecoratePendingCell,
  PENDING_CELL_CLASS_NAME,
  MARKER_CLASS_NAME,
  PREVIOUS_CLASS_NAME,
  PREVIOUS_MESSAGE_CLASS_NAME,
  VALUE_CLASS_NAME,
  NEW_VALUE_CLASS_NAME,
} from '../decoration';
import { CELL_CLIP_CLASS } from '../../../helpers/dom/element';
import { LINE_CLAMP_WRAPPER_CLASS_NAME } from '../../../renderers/baseRenderer/textTruncation';
import { textRenderer } from '../../../renderers/textRenderer/textRenderer';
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

    // One flex box holds both values, so the line can never break between them (`wordWrap`
    // makes the cell `pre-wrap`): the old value shrinks into the room the new one leaves.
    const value = td.firstChild;
    // The new value comes first, the order a reader meets; the stylesheet places the `<del>`.
    const [newValue, del, ...rest] = value.childNodes;

    expect(value.tagName).toBe('SPAN');
    expect(value.className).toBe(VALUE_CLASS_NAME);
    expect(value.hasAttribute('role')).toBe(false);
    expect(rest).toEqual([]);
    expect(del.tagName).toBe('DEL');
    expect(del.className).toBe(PREVIOUS_CLASS_NAME);
    expect(del.textContent).toBe('165.00');
    expect(del.getAttribute('aria-hidden')).toBe('true');
    // The old value is the only content of its element, so the stylesheet can cut it with an ellipsis.
    expect(del.childNodes.length).toBe(1);
    // The renderer's own nodes move, unchanged, into one flex item, which the stylesheet can wrap or clamp.
    expect(newValue.tagName).toBe('SPAN');
    expect(newValue.className).toBe(NEW_VALUE_CLASS_NAME);
    expect(newValue.hasAttribute('role')).toBe(false);
    expect(newValue.childNodes.length).toBe(1);
    expect(newValue.firstChild.nodeType).toBe(Node.TEXT_NODE);
    expect(newValue.textContent).toBe('170.00');
    expect(td.textContent).toBe('170.00165.00 changed from 165.00');
    // A leading space keeps the message apart from the value for a reader that reads the cell as one run.
    expect(td.querySelector(`.${PREVIOUS_MESSAGE_CLASS_NAME}`).textContent).toBe(' changed from 165.00');
    expect(td.querySelector(`.${PREVIOUS_MESSAGE_CLASS_NAME}`).hasAttribute('aria-hidden')).toBe(false);
  });

  it('shows nothing for an empty old value', () => {
    const td = createCell();

    decoratePendingCell(td, { ...plain, previousText: '', previousMessage: 'changed from ' });

    expect(td.querySelector(`.${VALUE_CLASS_NAME}`)).toBeNull();
    expect(td.firstChild.nodeType).toBe(Node.TEXT_NODE);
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

    expect(clip.childNodes.length).toBe(1);
    expect(clip.firstChild.className).toBe(VALUE_CLASS_NAME);
    expect(clip.firstChild.lastChild.tagName).toBe('DEL');
    expect(clip.firstChild.firstChild.textContent).toBe('170.00');
  });

  it('puts the old value inside the line clamp wrapper', () => {
    const td = document.createElement('td');
    const wrapper = document.createElement('div');

    wrapper.className = LINE_CLAMP_WRAPPER_CLASS_NAME;
    wrapper.appendChild(document.createTextNode('long text'));
    td.appendChild(wrapper);
    document.body.appendChild(td);

    decoratePendingCell(td, { ...plain, previousText: 'old', previousMessage: 'changed from old' });

    expect(wrapper.childNodes.length).toBe(1);
    expect(wrapper.firstChild.className).toBe(VALUE_CLASS_NAME);
    expect(wrapper.firstChild.lastChild.tagName).toBe('DEL');
    expect(wrapper.firstChild.lastChild.textContent).toBe('old');
    expect(wrapper.firstChild.firstChild.className).toBe(NEW_VALUE_CLASS_NAME);
    expect(wrapper.firstChild.firstChild.textContent).toBe('long text');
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

    const rendered = [...td.childNodes];

    decoratePendingCell(td, withPrevious);
    undecoratePendingCell(td);

    // The renderer's nodes are back where they were: the same nodes, in the same order, and nothing else.
    expect([...td.childNodes]).toEqual(rendered);
    expect(td.querySelector(`.${MARKER_CLASS_NAME}`)).toBeNull();
    expect(td.querySelector(`.${PREVIOUS_CLASS_NAME}`)).toBeNull();
    expect(td.querySelector(`.${PREVIOUS_MESSAGE_CLASS_NAME}`)).toBeNull();
    expect(td.querySelector(`.${VALUE_CLASS_NAME}`)).toBeNull();
    expect(td.querySelector(`.${NEW_VALUE_CLASS_NAME}`)).toBeNull();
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

  it('leaves nothing behind once the text renderer paints the recycled cell again', () => {
    const td = createCell('170.00', '');

    decoratePendingCell(td, withPrevious);
    textRenderer({}, td, 0, 0, 'a', 'next', {});

    // The renderer empties a cell that holds more than one node, the decoration included.
    expect(td.querySelector(`.${VALUE_CLASS_NAME}`)).toBeNull();

    undecoratePendingCell(td);

    expect(td.childNodes.length).toBe(1);
    expect(td.textContent).toBe('next');
  });

  it('leaves nothing behind once the text renderer paints a clamped cell again', () => {
    const td = createCell('', '');
    const meta = { textEllipsis: 2 };

    textRenderer({}, td, 0, 0, 'a', 'long text', meta);
    decoratePendingCell(td, { ...withPrevious, previousText: 'old' });
    textRenderer({}, td, 0, 0, 'a', 'next', meta);
    undecoratePendingCell(td);

    const wrapper = td.firstChild;

    expect(td.childNodes.length).toBe(1);
    expect(wrapper.className).toBe(LINE_CLAMP_WRAPPER_CLASS_NAME);
    expect(wrapper.childNodes.length).toBe(1);
    expect(wrapper.firstChild.nodeType).toBe(Node.TEXT_NODE);
    expect(wrapper.textContent).toBe('next');
  });

  it('leaves nothing behind in the clip wrapper once the text renderer paints it again', () => {
    const td = document.createElement('td');
    const clip = document.createElement('div');

    clip.className = CELL_CLIP_CLASS;
    clip.appendChild(document.createTextNode('170.00'));
    td.appendChild(clip);
    document.body.appendChild(td);

    decoratePendingCell(td, withPrevious);
    // The engine folds the cell's children into the clip wrapper after the paint.
    [...td.childNodes].filter(node => node !== clip).forEach(node => clip.appendChild(node));
    textRenderer({}, td, 0, 0, 'a', 'next', {});
    undecoratePendingCell(td);

    expect(td.childNodes.length).toBe(1);
    expect(td.firstChild).toBe(clip);
    expect(clip.childNodes.length).toBe(1);
    expect(clip.textContent).toBe('next');
  });

  it('does nothing to a cell it never decorated', () => {
    const td = createCell();
    const before = td.outerHTML;

    undecoratePendingCell(td);

    expect(td.outerHTML).toBe(before);
  });
});
