import {
  ICON_NAMES,
  getIconClassName,
  getIconCssVariable,
  isGlyphValue,
  toGlyphUrl,
  splitIcons,
} from '../utils/icons';
import mainIcons from '../../static/variables/icons/main';
import horizonIcons from '../../static/variables/icons/horizon';

describe('icon utils', () => {
  // The icons the pivot table UI draws: a drag grip, the field actions, the swap of rows and
  // columns, the "More" button, and one icon per zone.
  describe('the pivot UI icons', () => {
    const PIVOT_UI_ICONS = [
      'grip', 'edit', 'delete', 'swap', 'more', 'pivotFilters', 'pivotColumns', 'pivotRows', 'pivotValues',
    ];

    it.each(PIVOT_UI_ICONS)('ships `%s` as an SVG glyph in every built-in icon set', (name) => {
      expect(ICON_NAMES).toContain(name);

      [mainIcons, horizonIcons].forEach((icons) => {
        expect(isGlyphValue(icons[name])).toBe(true);
        expect(icons[name].startsWith('data:image/svg+xml;charset=utf-8,%3Csvg ')).toBe(true);
        expect(decodeURIComponent(icons[name])).toMatch(/viewBox='0 0 16 16'.*currentColor.*<\/svg>$/);
      });
    });

    it('draws each of them, and no icon the set already had, with its own artwork', () => {
      [mainIcons, horizonIcons].forEach((icons) => {
        const others = Object.keys(icons).filter(name => !PIVOT_UI_ICONS.includes(name)).map(name => icons[name]);
        const glyphs = PIVOT_UI_ICONS.map(name => icons[name]);

        expect(new Set(glyphs).size).toBe(PIVOT_UI_ICONS.length);
        expect(glyphs.filter(glyph => others.includes(glyph))).toEqual([]);
      });
    });

    it('derives their class and variable names', () => {
      expect(getIconClassName('pivotFilters')).toBe('ht-icon-pivot-filters');
      expect(getIconCssVariable('grip')).toBe('--ht-icon-grip');
    });
  });

  it('derives kebab-case class and variable names', () => {
    expect(getIconClassName('arrowRightWithBar')).toBe('ht-icon-arrow-right-with-bar');
    expect(getIconCssVariable('caretHiddenUp')).toBe('--ht-icon-caret-hidden-up');
  });

  it('classifies glyph strings', () => {
    expect(isGlyphValue('data:image/svg+xml,%3Csvg%3E')).toBe(true);
    expect(isGlyphValue('<svg viewBox="0 0 16 16"></svg>')).toBe(true);
    expect(isGlyphValue('  <svg></svg>')).toBe(true);
    expect(isGlyphValue('url("/icons/arrow.svg")')).toBe(true);
    expect(isGlyphValue('/static/arrow.svg')).toBe(true);
    expect(isGlyphValue('ti ti-chevron-right')).toBe(false);
    expect(isGlyphValue('material-symbols-outlined')).toBe(false);
  });

  // In 18.1 every string icon value was wrapped in `url(...)`. Each of these worked there and
  // must still be a glyph, not a class list that paints nothing.
  it('classifies every URL shape an 18.1 icons config held as a glyph', () => {
    expect(isGlyphValue('https://cdn.example.com/search.png')).toBe(true);
    expect(isGlyphValue('http://cdn.example.com/icons/search')).toBe(true);
    expect(isGlyphValue('//cdn.example.com/search.svg')).toBe(true);
    expect(isGlyphValue('/icons/check.svg?v=2')).toBe(true);
    expect(isGlyphValue('./icons/check.svg#dark')).toBe(true);
    expect(isGlyphValue('../icons/check')).toBe(true);
    expect(isGlyphValue('icons/check.png')).toBe(true);
    expect(isGlyphValue('arrow.webp?v=3')).toBe(true);
    expect(isGlyphValue('blob:https://example.com/0f1e')).toBe(true);
    expect(isGlyphValue('URL("/a.svg")')).toBe(true);
    expect(isGlyphValue('<?xml version="1.0"?><svg xmlns="http://www.w3.org/2000/svg"></svg>')).toBe(true);
  });

  it('keeps class lists that only look like paths as class lists', () => {
    // A Tailwind-style fraction and an icon-font class are not URLs.
    expect(isGlyphValue('size-4 w-1/2')).toBe(false);
    expect(isGlyphValue('fa-solid fa-image')).toBe(false);
    expect(isGlyphValue('i-mdi:check')).toBe(false);
    expect(isGlyphValue('ti ti-svg')).toBe(false);
    expect(isGlyphValue('icon-png fa-solid')).toBe(false);
  });

  it('classifies image paths with less common extensions, spaces, or a query as glyphs', () => {
    expect(isGlyphValue('icons/my star.svg')).toBe(true);
    expect(isGlyphValue('sprites/check.svgz')).toBe(true);
    expect(isGlyphValue('img/a.tif')).toBe(true);
    expect(isGlyphValue('img/a.tiff?v=1')).toBe(true);
    expect(isGlyphValue('icons/anim.apng')).toBe(true);
    expect(isGlyphValue('photo.jfif')).toBe(true);
    expect(isGlyphValue('icons/check.jxl#dark')).toBe(true);
    expect(isGlyphValue('api/icon?name=x')).toBe(true);
  });

  it('adds the SVG namespace to markup whose root lacks it', () => {
    const encoded = markup => `data:image/svg+xml;charset=utf-8,${encodeURIComponent(markup)}`;

    expect(toGlyphUrl('<svg viewBox="0 0 16 16"><path d="M0 0"/></svg>'))
      .toBe(encoded('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 16 16"><path d="M0 0"/></svg>'));
    expect(toGlyphUrl('<svg>x</svg>')).toBe(encoded('<svg xmlns="http://www.w3.org/2000/svg">x</svg>'));
    expect(toGlyphUrl('<?xml version="1.0"?><svg viewBox="0 0 1 1"></svg>'))
      .toBe(encoded('<?xml version="1.0"?><svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1 1"></svg>'));
    // `xmlns:xlink` alone does not declare the default namespace.
    expect(toGlyphUrl('<svg xmlns:xlink="http://www.w3.org/1999/xlink"></svg>'))
      .toBe(encoded('<svg xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink"></svg>'));
    // Only the root is touched; a nested `<svg>` inherits the namespace.
    expect(toGlyphUrl('<svg><svg viewBox="0 0 1 1"></svg></svg>'))
      .toBe(encoded('<svg xmlns="http://www.w3.org/2000/svg"><svg viewBox="0 0 1 1"></svg></svg>'));
  });

  it('keeps markup that already declares the SVG namespace byte-identical', () => {
    const markup = '<svg viewBox="0 0 16 16" xmlns="http://www.w3.org/2000/svg"><path d="M0 0"/></svg>';
    const singleQuoted = '<svg xmlns=\'http://www.w3.org/2000/svg\'></svg>';

    expect(toGlyphUrl(markup)).toBe(`data:image/svg+xml;charset=utf-8,${encodeURIComponent(markup)}`);
    expect(toGlyphUrl(singleQuoted)).toBe(`data:image/svg+xml;charset=utf-8,${encodeURIComponent(singleQuoted)}`);
  });

  it('encodes markup with an XML prolog as an SVG data URI', () => {
    const markup = '<?xml version="1.0"?><svg xmlns="http://www.w3.org/2000/svg"></svg>';

    expect(toGlyphUrl(markup)).toBe(`data:image/svg+xml;charset=utf-8,${encodeURIComponent(markup)}`);
    expect(toGlyphUrl('/icons/check.svg?v=2')).toBe('/icons/check.svg?v=2');
  });

  it('normalizes glyph values to a bare URL', () => {
    expect(toGlyphUrl('data:image/svg+xml,%3Csvg%3E')).toBe('data:image/svg+xml,%3Csvg%3E');
    expect(toGlyphUrl('url("/a.svg")')).toBe('/a.svg');
    expect(toGlyphUrl('url(\'/a.svg\')')).toBe('/a.svg');
    expect(toGlyphUrl('/a.svg')).toBe('/a.svg');
    expect(toGlyphUrl('<svg viewBox="0 0 1 1"/>'))
      .toBe(`data:image/svg+xml;charset=utf-8,${
        encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1 1"/>')}`);
  });

  it('splits glyphs from external values', () => {
    const renderer = () => {};
    const { glyphs, external } = splitIcons({
      arrowRight: 'data:image/svg+xml,%3Csvg%3E',
      arrowLeft: 'ti ti-chevron-left',
      check: renderer,
    });

    expect(glyphs).toEqual({ arrowRight: 'data:image/svg+xml,%3Csvg%3E' });
    expect(external.get('arrowLeft')).toBe('ti ti-chevron-left');
    expect(external.get('check')).toBe(renderer);
    expect(external.has('arrowRight')).toBe(false);
  });

  it('drops keys that are not icon names, so they never reach the generated CSS', () => {
    const { glyphs, external } = splitIcons({
      arrowRight: 'data:image/svg+xml,%3Csvg%3E',
      'x} .handsontable{display:none': 'data:image/svg+xml,%3Csvg%3E',
      notAnIcon: 'ti ti-x',
    });

    expect(glyphs).toEqual({ arrowRight: 'data:image/svg+xml,%3Csvg%3E' });
    expect(external.size).toBe(0);
  });

  it('tolerates a url() without its closing paren and strips line breaks', () => {
    expect(toGlyphUrl('url(icons/check.svg')).toBe('icons/check.svg');
    expect(toGlyphUrl('url("icons/check.svg")')).toBe('icons/check.svg');
    expect(toGlyphUrl('data:image/svg+xml,%3Csvg%3E\r\n')).toBe('data:image/svg+xml,%3Csvg%3E');
    expect(toGlyphUrl('url(\n"icons/check.svg"\n)')).toBe('icons/check.svg');
  });

  it('keeps ICON_NAMES in sync with both generated icon sets', () => {
    const names = [...ICON_NAMES].sort();

    expect(Object.keys(mainIcons).sort()).toEqual(names);
    expect(Object.keys(horizonIcons).sort()).toEqual(names);
  });
});
