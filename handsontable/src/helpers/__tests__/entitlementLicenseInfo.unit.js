/* eslint no-console: off */
import {
  SUBSCRIPTION_KEY,
  SUBSCRIPTION_EXTERNAL_KEY,
  NO_CONSOLE_WARNS_KEY,
  NO_UI_WARNS_KEY,
  TRIAL_KEY,
  TRIAL_NO_CONSOLE_WARNS_KEY,
  TRIAL_NO_UI_WARNS_KEY,
  PERPETUAL_KEY,
  PERPETUAL_NO_UI_WARNS_KEY,
  HF_ONLY_KEY,
  SPONSORED_ATTRIBUTION_BAR_KEY,
  SPONSORED_ATTRIBUTION_BAR_EXTERNAL_KEY,
  SPONSORED_NO_ATTRIBUTION_BAR_KEY,
  PERPETUAL_ATTRIBUTION_BAR_KEY,
  PERPETUAL_ATTRIBUTION_BAR_NO_UI_WARNS_KEY,
  ATTRIBUTION_BAR_EMPTY_CLAUSE_KEY,
  SPONSORED_RETIRED_BADGE_FLAG_KEY,
} from '../../utils/entitlementLicenseKey/__tests__/fixtures';
import { blockOf, buildTestKey, payloadOf, proseOf } from '../../utils/entitlementLicenseKey/__tests__/buildTestKey';

const LICENSE_INFO_CLASS = 'hot-display-license-info';
// Reference instants inside each window of the fixtures, so no test ever touches the real clock.
// The trial fixture runs to 2026-09-26 (notice 45, grace 15); the subscription one to 2027-08-12
// (notice 60, grace 90).
const TRIAL_RUNNING = Date.parse('2026-09-16T00:00:00Z'); // 10 days left, inside the notice window
const TRIAL_LAST_DAY = Date.parse('2026-09-26T23:59:59Z'); // the last licensed day, licensed in full
const TRIAL_SOFT_STOP = Date.parse('2026-10-01T00:00:00Z'); // past the last licensed day, in grace
const TRIAL_HARD_STOP = Date.parse('2026-10-12T00:00:00Z'); // past the grace period
const SUBSCRIPTION_RUNNING = Date.parse('2027-01-01T00:00:00Z'); // 223 days left, outside the notice window
const SUBSCRIPTION_NOTICE = Date.parse('2027-07-13T00:00:00Z'); // 30 days left
const SUBSCRIPTION_SOFT_STOP = Date.parse('2027-08-20T00:00:00Z'); // past the last licensed day, in grace
const SUBSCRIPTION_HARD_STOP = Date.parse('2027-12-01T00:00:00Z'); // past the grace period
// The perpetual fixture covers builds released on or before 2027-08-12.
const BUILD_COVERED = '30/06/2027';
const BUILD_PAST_MAINTENANCE = '30/09/2027';
// The console copy of a missing and of an invalid key. Both point a developer, or the AI agent
// writing the code, to the two ways of getting a key without buying one.
const LICENSE_KEY_HELP_LINES = [
  'To set up your license key, see https://handsontable.com/docs/javascript-data-grid/license-key/.',
  'To get a free trial key, go to https://handsontable.com/evaluation/.',
  'For a non-commercial project, apply for a sponsored license at https://handsontable.com/sponsorship/.',
  'If you need any help, contact us at support@handsontable.com.',
];
const MISSING_KEY_CONSOLE_MESSAGE = [
  'The license key for Handsontable DataGrid is missing. Use your purchased key to activate the product.',
  ...LICENSE_KEY_HELP_LINES,
].join('\n');
const INVALID_KEY_CONSOLE_MESSAGE = [
  'The license key for Handsontable DataGrid is invalid.',
  ...LICENSE_KEY_HELP_LINES,
].join('\n');

describe('entitlement license notification (via _injectProductInfo)', () => {
  let _injectProductInfo;

  beforeEach(() => {
    // Reset the module-level once-per-page notification flags between tests.
    jest.resetModules();
    // eslint-disable-next-line global-require
    _injectProductInfo = require('../mixed')._injectProductInfo;

    spyOn(console, 'warn');
    spyOn(console, 'error');
    spyOn(console, 'info');
    spyOn(console, 'log');
  });

  const inject = (key, { now, releaseDate } = {}) => {
    if (typeof now === 'number') {
      spyOn(Date, 'now').and.returnValue(now);
    }

    const element = document.createElement('div').appendChild(document.createElement('div'));
    const node = _injectProductInfo({
      className: LICENSE_INFO_CLASS,
      key,
      element,
      releaseDate: releaseDate ?? BUILD_COVERED,
    });

    return { element, node, bar: () => element.querySelector(`.${LICENSE_INFO_CLASS}_inner`)?.innerHTML ?? null };
  };

  describe('a trial license', () => {
    it('should warn with the days left, and show no bar, while the trial runs', () => {
      const { node } = inject(TRIAL_KEY, { now: TRIAL_RUNNING });

      expect(console.warn).toHaveBeenCalledTimes(1);
      expect(console.warn).toHaveBeenCalledWith(
        'Your Handsontable DataGrid license key expires in 10 days. ' +
        'To continue using Handsontable, you need to purchase a license.'
      );
      expect(console.error).not.toHaveBeenCalled();
      expect(node).toBe(null);
    });

    it('should say the trial expires today on its last licensed day', () => {
      // The named day is licensed in full, so `daysRemaining` is 0 - and "expires in 0 days" would
      // tell a customer with a working license that it has already lapsed.
      const { node } = inject(TRIAL_KEY, { now: TRIAL_LAST_DAY });

      expect(console.warn).toHaveBeenCalledWith(
        'Your Handsontable DataGrid license key expires today. ' +
        'To continue using Handsontable, you need to purchase a license.'
      );
      expect(console.error).not.toHaveBeenCalled();
      expect(node).toBe(null);
    });

    it('should error and show the bar once the trial has expired', () => {
      const { node, bar } = inject(TRIAL_KEY, { now: TRIAL_SOFT_STOP });

      expect(console.error).toHaveBeenCalledWith(
        'Your Handsontable DataGrid trial license key expired on 2026-09-26 (UTC). ' +
        'To continue using Handsontable, you need to purchase a license.'
      );
      // The badge popover auto-opens with these same two sentences, and the bar stays anyway: it is
      // the only surface with a focusable link, and the only one that survives the popover being
      // dismissed. See the note on `entitlementDomMessages` in `helpers/mixed.ts`.
      expect(node).not.toBe(null);
      expect(bar()).toBe(
        'Your Handsontable DataGrid license key has expired. To continue using Handsontable, you need to ' +
        'purchase a license. <a href="mailto:sales@handsontable.com">Contact Sales</a>.'
      );
    });

    it('should error, and leave the bar to the lock screen, once the grace period is over', () => {
      const { node } = inject(TRIAL_KEY, { now: TRIAL_HARD_STOP });

      expect(console.error).toHaveBeenCalledWith(
        'Your Handsontable DataGrid trial license key expired on 2026-09-26 (UTC). You may no longer use ' +
        'Handsontable under the trial license. To continue using the software, contact ' +
        'sales@handsontable.com to purchase a valid license.'
      );
      expect(node).toBe(null);
    });

    it('should say nothing more than once per page', () => {
      inject(TRIAL_KEY, { now: TRIAL_RUNNING });
      inject(TRIAL_KEY);
      inject(TRIAL_KEY);

      expect(console.warn).toHaveBeenCalledTimes(1);
    });
  });

  describe('a subscription license', () => {
    it('should stay silent while the license is comfortably inside its term', () => {
      const { node } = inject(SUBSCRIPTION_KEY, { now: SUBSCRIPTION_RUNNING });

      expect(console.warn).not.toHaveBeenCalled();
      expect(console.error).not.toHaveBeenCalled();
      expect(node).toBe(null);
    });

    it('should warn inside the notice window, naming the date in UTC', () => {
      inject(SUBSCRIPTION_KEY, { now: SUBSCRIPTION_NOTICE });

      expect(console.warn).toHaveBeenCalledWith(
        'Your Handsontable DataGrid subscription license expires on 2027-08-12 (UTC). ' +
        'To renew your license, contact sales@handsontable.com.'
      );
    });

    it('should error, with no bar, once the license has expired', () => {
      const { node } = inject(SUBSCRIPTION_KEY, { now: SUBSCRIPTION_SOFT_STOP });

      expect(console.error).toHaveBeenCalledWith(
        'Your Handsontable DataGrid subscription license expired on 2027-08-12 (UTC). To continue using the ' +
        'software, contact sales@handsontable.com to purchase a valid license key.'
      );
      expect(node).toBe(null);
    });

    it('should keep the same message after the grace period, and never block', () => {
      const { node } = inject(SUBSCRIPTION_KEY, { now: SUBSCRIPTION_HARD_STOP });

      expect(console.error).toHaveBeenCalledWith(
        'Your Handsontable DataGrid subscription license expired on 2027-08-12 (UTC). To continue using the ' +
        'software, contact sales@handsontable.com to purchase a valid license key.'
      );
      expect(node).toBe(null);
    });

    [
      ['on one line', SUBSCRIPTION_KEY.replace(/\s+/g, ' ')],
      ['with Windows line endings and surrounding whitespace', `\n  ${SUBSCRIPTION_KEY.replace(/\n/g, '\r\n')}\r\n`],
      ['with its line breaks saved as text ("\\n")', `${SUBSCRIPTION_KEY.replace(/\n/g, '\\n')}\n`],
    ].forEach(([form, key]) => {
      it(`should read the key pasted ${form}`, () => {
        inject(key, { now: SUBSCRIPTION_NOTICE });

        expect(console.warn).toHaveBeenCalledWith(
          'Your Handsontable DataGrid subscription license expires on 2027-08-12 (UTC). ' +
          'To renew your license, contact sales@handsontable.com.'
        );
      });
    });
  });

  describe('a perpetual license', () => {
    it('should stay silent on a build released on or before the maintenance date', () => {
      const { node } = inject(PERPETUAL_KEY, { now: SUBSCRIPTION_HARD_STOP, releaseDate: BUILD_COVERED });

      expect(console.warn).not.toHaveBeenCalled();
      expect(console.error).not.toHaveBeenCalled();
      expect(node).toBe(null);
    });

    it('should error and show the bar on a build released after the maintenance date', () => {
      const { node, bar } = inject(PERPETUAL_KEY, {
        now: SUBSCRIPTION_RUNNING,
        releaseDate: BUILD_PAST_MAINTENANCE,
      });

      expect(console.error).toHaveBeenCalledWith(
        'The license key for Handsontable DataGrid expired on 2027-08-12, and is not valid for the installed ' +
        `version ${process.env.HOT_VERSION}. Renew your license key or downgrade to a version ` +
        'released on or before 2027-08-12. If you need any help, contact us at sales@handsontable.com.'
      );
      expect(node).not.toBe(null);
      expect(bar()).toContain('expired on 2027-08-12, and is not valid for the installed version');
    });

    it('should not read the clock at all', () => {
      inject(PERPETUAL_KEY, { now: Date.parse('2035-01-01T00:00:00Z'), releaseDate: BUILD_COVERED });

      expect(console.error).not.toHaveBeenCalled();
    });
  });

  describe('the silencing flags', () => {
    it('should say nothing on either channel for a key issued for external use', () => {
      const { node } = inject(SUBSCRIPTION_EXTERNAL_KEY, { now: SUBSCRIPTION_SOFT_STOP });

      expect(console.warn).not.toHaveBeenCalled();
      expect(console.error).not.toHaveBeenCalled();
      expect(node).toBe(null);
    });

    it('should keep the console quiet and the bar loud with no-console-warns', () => {
      // A soft-stopped trial is the state that speaks on BOTH channels, so it is the one that can
      // show a flag closing exactly one of them.
      const { node, bar } = inject(TRIAL_NO_CONSOLE_WARNS_KEY, { now: TRIAL_SOFT_STOP });

      expect(console.warn).not.toHaveBeenCalled();
      expect(console.error).not.toHaveBeenCalled();
      expect(node).not.toBe(null);
      expect(bar()).toContain('Your Handsontable DataGrid license key has expired.');
    });

    it('should keep the bar quiet and the console loud with no-ui-warns', () => {
      const { node } = inject(TRIAL_NO_UI_WARNS_KEY, { now: TRIAL_SOFT_STOP });

      expect(console.error).toHaveBeenCalledWith(
        'Your Handsontable DataGrid trial license key expired on 2026-09-26 (UTC). ' +
        'To continue using Handsontable, you need to purchase a license.'
      );
      expect(node).toBe(null);
    });

    it('should hide the maintenance bar of a perpetual license with no-ui-warns', () => {
      const { node } = inject(PERPETUAL_NO_UI_WARNS_KEY, {
        now: SUBSCRIPTION_RUNNING,
        releaseDate: BUILD_PAST_MAINTENANCE,
      });

      expect(console.error).toHaveBeenCalledWith(expect.stringContaining(
        'The license key for Handsontable DataGrid expired on 2027-08-12'
      ));
      expect(node).toBe(null);
    });

    it('should silence a subscription notice carrying no-console-warns', () => {
      inject(NO_CONSOLE_WARNS_KEY, { now: SUBSCRIPTION_NOTICE });

      expect(console.warn).not.toHaveBeenCalled();
    });

    it('should leave a subscription notice audible when only the UI channel is closed', () => {
      // A subscription has no UI of its own, so `no-ui-warns` must not touch its console warning.
      inject(NO_UI_WARNS_KEY, { now: SUBSCRIPTION_NOTICE });

      expect(console.warn).toHaveBeenCalledWith(
        'Your Handsontable DataGrid subscription license expires on 2027-08-12 (UTC). ' +
        'To renew your license, contact sales@handsontable.com.'
      );
    });
  });

  describe('a key that is not a Handsontable license', () => {
    // DEV-2562: an unreadable key still warns in the console, but its BAR is gone - the blocking
    // modal (`utils/licenseBranding/lockScreen.ts`) carries those sentences now, and two license
    // surfaces repeating one message would be noise.
    it('should treat a key granting only another product as invalid, with no bar', () => {
      const { node } = inject(HF_ONLY_KEY, { now: SUBSCRIPTION_RUNNING });

      expect(console.warn).toHaveBeenCalledWith(INVALID_KEY_CONSOLE_MESSAGE);
      expect(node).toBe(null);
    });

    it('should treat a tampered key as invalid, with no bar', () => {
      const { node } = inject(`${SUBSCRIPTION_KEY.slice(0, -3)}00]`, { now: SUBSCRIPTION_RUNNING });

      expect(console.warn).toHaveBeenCalledWith(INVALID_KEY_CONSOLE_MESSAGE);
      expect(node).toBe(null);
    });

    [
      ['the bare block, without the prose', blockOf(SUBSCRIPTION_KEY)],
      ['a key whose prose was edited', SUBSCRIPTION_KEY.replace('valid until 2027-08-12', 'valid until 2099-08-12')],
      ['a key with text after the block', `${SUBSCRIPTION_KEY} extra`],
    ].forEach(([form, key]) => {
      it(`should treat ${form} as invalid`, () => {
        inject(key, { now: SUBSCRIPTION_RUNNING });

        expect(console.warn).toHaveBeenCalledWith(INVALID_KEY_CONSOLE_MESSAGE);
      });
    });
  });

  describe('the legacy path (regression)', () => {
    it('should keep reporting a missing key in the console, and no longer in a bar', () => {
      const { node } = inject(undefined, { now: SUBSCRIPTION_RUNNING });

      expect(console.warn).toHaveBeenCalledWith(MISSING_KEY_CONSOLE_MESSAGE);
      // Only the bar gave way to the blocking modal.
      expect(node).toBe(null);
    });

    it('should report the non-commercial key as invalid, without a bar (Handsontable 19.0)', () => {
      const { node } = inject('non-commercial-and-evaluation', { now: SUBSCRIPTION_RUNNING });

      // The key an AI agent still writes from older docs: the message sends it to a trial or a
      // sponsored license.
      expect(console.warn).toHaveBeenCalledWith(INVALID_KEY_CONSOLE_MESSAGE);
      expect(console.error).not.toHaveBeenCalled();
      expect(node).toBe(null);
    });

    it('should keep reporting a malformed legacy key as invalid, and no longer in a bar', () => {
      const { node } = inject('00000-00000-00000-00000-00000', { now: SUBSCRIPTION_RUNNING });

      expect(console.warn).toHaveBeenCalledWith(expect.stringContaining(
        'The license key for Handsontable DataGrid is invalid.'
      ));
      expect(node).toBe(null);
    });

    it('should still show the bar for a legacy key that expired - it was valid, it just lapsed', () => {
      // A real legacy key that expired on 23/05/2011, so it is expired against any modern build.
      const { node, bar } = inject('d0134-95841-770f2-c4f21-3751d', { now: SUBSCRIPTION_RUNNING });

      // Only the two INSTALL faults block. A lapsed key keeps the bar it always had, so an
      // application that is merely out of maintenance is never taken off the air.
      expect(node).not.toBe(null);
      expect(bar()).toContain('expired on');
    });
  });
});

describe('the `attributionBar` facet of the license state (DEV-3413)', () => {
  let _getLicenseState;

  beforeEach(() => {
    jest.resetModules();
    // eslint-disable-next-line global-require
    _getLicenseState = require('../mixed')._getLicenseState;
  });

  it('should read `attributionBar` from a key whose Handsontable entry carries the flag', () => {
    expect(_getLicenseState(SPONSORED_ATTRIBUTION_BAR_KEY).attributionBar).toBe(true);
  });

  it('should read `attributionBar` from a perpetual key, whose entry is a `release_until` one', () => {
    expect(_getLicenseState(PERPETUAL_ATTRIBUTION_BAR_KEY).attributionBar).toBe(true);
  });

  it('should keep `attributionBar` on a perpetual key that also carries `no-ui-warns`', () => {
    const { attributionBar, channels } = _getLicenseState(PERPETUAL_ATTRIBUTION_BAR_NO_UI_WARNS_KEY);

    expect(channels.ui).toBe(false);
    expect(attributionBar).toBe(true);
  });

  it('should read `attributionBar` from a key whose attribution bar clause is empty', () => {
    expect(_getLicenseState(ATTRIBUTION_BAR_EMPTY_CLAUSE_KEY).attributionBar).toBe(true);
  });

  it('should read `attributionBar` from a trial key that carries the flag, and keep it a trial', () => {
    const payload = payloadOf(TRIAL_KEY);

    payload.products.handsontable.flags = [...payload.products.handsontable.flags, 'attribution-bar'];

    const { attributionBar, lifecycle } = _getLicenseState(buildTestKey(payload, { prose: proseOf(TRIAL_KEY).trim() }));

    expect(lifecycle.isTrial).toBe(true);
    expect(attributionBar).toBe(true);
  });

  it('should keep `attributionBar` on a key whose silencing flags close both channels', () => {
    const { attributionBar, channels } = _getLicenseState(SPONSORED_ATTRIBUTION_BAR_EXTERNAL_KEY);

    expect(channels).toEqual({ console: false, ui: false });
    expect(attributionBar).toBe(true);
  });

  // The flag is read from the key, whatever lifecycle state the key is in, so a license that has run out
  // keeps the bar. Every other test of a lapsed license uses a key without the flag.
  describe('on a license that has run out', () => {
    // PERPETUAL_ATTRIBUTION_BAR_KEY covers the builds released on or before 2099-12-31.
    const BUILD_PAST_PERPETUAL_ATTRIBUTION_BAR = '01/01/2100';
    // SPONSORED_ATTRIBUTION_BAR_KEY runs to 2027-11-04, and its 90-day grace period ends on 2028-02-02.
    const SPONSORED_ATTRIBUTION_BAR_PAST_GRACE = Date.parse('2028-03-01T00:00:00Z');

    it('should keep `attributionBar` on a perpetual key read by a build released after its maintenance date', () => {
      const { attributionBar, channels, lifecycle } = _getLicenseState(
        PERPETUAL_ATTRIBUTION_BAR_KEY,
        BUILD_PAST_PERPETUAL_ATTRIBUTION_BAR,
      );

      expect(lifecycle.state).toBe('release_expired');
      expect(channels.ui).toBe(true);
      expect(attributionBar).toBe(true);
    });

    it('should keep `attributionBar` on that key with `no-ui-warns`, which closes the UI channel', () => {
      const { attributionBar, channels, lifecycle } = _getLicenseState(
        PERPETUAL_ATTRIBUTION_BAR_NO_UI_WARNS_KEY,
        BUILD_PAST_PERPETUAL_ATTRIBUTION_BAR,
      );

      expect(lifecycle.state).toBe('release_expired');
      expect(channels.ui).toBe(false);
      expect(attributionBar).toBe(true);
    });

    it('should keep `attributionBar` on a sponsored key past its grace period', () => {
      spyOn(Date, 'now').and.returnValue(SPONSORED_ATTRIBUTION_BAR_PAST_GRACE);

      const { attributionBar, lifecycle } = _getLicenseState(SPONSORED_ATTRIBUTION_BAR_KEY);

      expect(lifecycle.state).toBe('usage_hard_stop');
      expect(attributionBar).toBe(true);
    });
  });

  it.each([
    ['a sponsored key without the flag', SPONSORED_NO_ATTRIBUTION_BAR_KEY],
    ['a sponsored key with the retired `badge` flag (DEV-4153), an unknown flag now', SPONSORED_RETIRED_BADGE_FLAG_KEY],
    ['a subscription key', SUBSCRIPTION_KEY],
    ['a trial key without the flag (the `trial` flag alone asks for no bar, DEV-3413)', TRIAL_KEY],
    ['a key that grants no Handsontable license', HF_ONLY_KEY],
    ['the non-commercial key', 'non-commercial-and-evaluation'],
    ['a malformed legacy key', '00000-00000-00000-00000-00000'],
    ['no key', undefined],
  ])('should read no `attributionBar` from %s', (_label, key) => {
    expect(_getLicenseState(key).attributionBar).toBe(false);
  });
});
