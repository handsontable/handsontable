/**
 * The CSS properties whose presence on an element makes it the containing block for its
 * `position: fixed` descendants, instead of the viewport.
 *
 * Every one of them is checked because any single one is enough: a grid inside a centred modal
 * (`transform: translate(-50%, -50%)`) is the common case, and `filter`, `backdrop-filter`,
 * `perspective`, `contain` and the matching `will-change` hints all do the same thing.
 */
const FIXED_CONTAINING_BLOCK_PROPS = [
  'transform',
  'translate',
  'rotate',
  'scale',
  'perspective',
  'filter',
  'backdropFilter',
] as const;

/**
 * The `contain` values that make an element the containing block for fixed descendants. `size` and
 * `inline-size` alone do not.
 */
const FIXED_CONTAINING_BLOCK_CONTAIN = ['paint', 'layout', 'strict', 'content'];

/**
 * The `will-change` hints that make an element the containing block for fixed descendants, even
 * while the property they name is still `none`: one per property checked above, plus `contain`.
 * `container-type` is left out on purpose - a hint naming it does not.
 */
const FIXED_CONTAINING_BLOCK_WILL_CHANGE = [
  'transform',
  'translate',
  'rotate',
  'scale',
  'perspective',
  'filter',
  'backdrop-filter',
  'contain',
];

/**
 * Tells whether an element is the containing block for its `position: fixed` descendants.
 *
 * @param {CSSStyleDeclaration} style The element's computed style.
 * @returns {boolean}
 */
export function establishesFixedContainingBlock(style: CSSStyleDeclaration): boolean {
  const hasProp = FIXED_CONTAINING_BLOCK_PROPS.some((prop) => {
    const value = (style as unknown as Record<string, string>)[prop];

    return value !== undefined && value !== '' && value !== 'none';
  });

  if (hasProp) {
    return true;
  }

  const containValue = style.contain ?? '';

  if (FIXED_CONTAINING_BLOCK_CONTAIN.some(token => containValue.split(/\s+/).includes(token))) {
    return true;
  }

  const willChange = style.willChange ?? '';

  // `container-type` is deliberately NOT checked. It once implied layout containment, which does
  // make an element the containing block, but the CSS working group dropped that: measured in
  // Chromium 148 and 151, Firefox 153 and WebKit 26.5, no value of it (`size`, `inline-size`,
  // `scroll-state`) anchors a fixed descendant. Checking it moved the list away from its cell by the
  // container's offset in every container-query layout - measured 208px on the clip fixture.
  return FIXED_CONTAINING_BLOCK_WILL_CHANGE.some(token => willChange.split(/[\s,]+/).includes(token));
}
