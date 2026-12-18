import mainIcons from 'handsontable/themes/static/variables/icons/main';
import horizonIcons from 'handsontable/themes/static/variables/icons/horizon';

// An icon is a mask, drawn in the color of the text beside it. An `opacity` inside the SVG fades the
// mask, so the search icon was drawn at half strength next to full-strength text and a full-strength
// select arrow. Its strength is the text color's alone.
const ICONS = {
  main: mainIcons,
  horizon: horizonIcons,
};

describe('search icon', () => {
  it.each(Object.keys(ICONS))('should carry no opacity of its own (%s icons)', (set) => {
    const svg = decodeURIComponent(ICONS[set].search);

    expect(svg).toContain('<path');
    expect(svg).not.toMatch(/opacity/);
  });
});
