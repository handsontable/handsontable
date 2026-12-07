module.exports = {
  plugins: ['stylelint-plugin-handsontable'],
  rules: {
    // Ban the `:has()` relational pseudo-class: it makes Chrome re-run document-scaled style
    // invalidation on every matching DOM mutation (every grid scroll re-render). Drive the style
    // from a JS-toggled class instead. See `.config/plugin/stylelint/rules/no-has-selector.js`.
    'handsontable/no-has-selector': true,
    'selector-class-pattern': null,
    'color-hex-length': null,
    'value-keyword-case': null,
    'no-descending-specificity': null,
    'declaration-block-no-redundant-longhand-properties': null,
    'comment-empty-line-before': null,
    'property-no-vendor-prefix': null,
    'value-no-vendor-prefix': null,
    'shorthand-property-no-redundant-values': null,
    'selector-not-notation': null,
    'font-family-name-quotes': null,
    'color-function-notation': null,
    'alpha-value-notation': null,
    'selector-attribute-quotes': null,
    'function-url-quotes': null,
    'number-max-precision': null,
  },
  overrides: [
    {
      files: ['**/*.scss'],
      extends: ['stylelint-config-standard-scss'],
      rules: {
        'scss/operator-no-newline-after': null,
        'scss/at-mixin-argumentless-call-parentheses': null,
        'scss/double-slash-comment-empty-line-before': null,
      },
    },
    {
      // The styles of the shared UI layer use logical properties only, so one rule serves LTR and
      // RTL with no `[dir="rtl"]` override. Banned: the properties that name the left or the right
      // side, `width` with them, and the `left` and `right` values of `text-align` and
      // `caption-side`. The block axis (`top`, `bottom`, `height`) is not banned: the grid is never
      // laid out in a vertical writing mode. Not caught, so a review still has to look for them: a
      // shorthand whose values are physical by position (`margin`, `padding`, `inset`, or
      // `border-radius` with four values), `background-position`, a `translateX()`, and the
      // inline offset of a `box-shadow`.
      files: ['**/styles/components/ui/**/*.scss'],
      rules: {
        'property-disallowed-list': [
          [
            'left', 'right', 'float', 'clear', 'width', 'min-width', 'max-width',
            '/^(margin|padding)-(left|right)$/',
            '/^border-(left|right)(-.+)?$/',
            '/^border-(top|bottom)-(left|right)-radius$/',
            '/^scroll-(margin|padding)-(left|right)$/',
          ],
          { message: 'Use the logical property (inline-start / inline-end, inline-size) in the shared UI layer styles.' },
        ],
        'declaration-property-value-disallowed-list': [
          { 'text-align': ['left', 'right'], 'caption-side': ['left', 'right'] },
          { message: 'Use `start` or `end` in the shared UI layer styles.' },
        ],
      },
    },
    {
      files: ['**/*.css'],
      extends: ['stylelint-config-standard'],
    },
  ],
};
