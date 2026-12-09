import {
  install,
  uninstall,
  announce,
  cancelAnnouncement,
  getAnnouncementCount,
  hasPendingAnnouncement,
} from '../a11yAnnouncer';

/**
 * More installations than any test makes, so releasing that many leaves none behind.
 */
const MAX_INSTALLATIONS_PER_TEST = 10;

/**
 * Releases every installation and pending write a test left behind, so a test that fails before its
 * own `uninstall()` does not leave the regions installed for the tests after it. `uninstall()` without
 * an argument does nothing once nothing is installed.
 */
function releaseAllInstallations() {
  jest.clearAllTimers();

  for (let index = 0; index < MAX_INSTALLATIONS_PER_TEST; index += 1) {
    uninstall();
  }
}

describe('a11yAnnouncer', () => {
  beforeAll(() => {
    jest.useFakeTimers();
  });

  afterEach(() => {
    releaseAllInstallations();
  });

  afterAll(() => {
    jest.useRealTimers();
  });

  it('should create only one pair of live regions for multiple `install` function calls', () => {
    const portalElement = document.createElement('div');

    install(portalElement);

    expect(portalElement.childElementCount).toBe(2);
    expect(portalElement.firstChild.getAttribute('role')).toBe('status');
    expect(portalElement.firstChild.getAttribute('aria-live')).toBe('assertive');
    expect(portalElement.lastChild.getAttribute('role')).toBe('status');
    expect(portalElement.lastChild.getAttribute('aria-live')).toBe('polite');

    install(portalElement);

    expect(portalElement.childElementCount).toBe(2);

    install(portalElement);

    expect(portalElement.childElementCount).toBe(2);

    uninstall();

    expect(portalElement.childElementCount).toBe(2);

    uninstall();

    expect(portalElement.childElementCount).toBe(2);

    uninstall();

    expect(portalElement.childElementCount).toBe(0);

    portalElement.remove();
  });

  it('should update the text of the internal DOM element with timeout', () => {
    const portalElement = document.createElement('div');

    install(portalElement);

    const internalAnnouncer = portalElement.firstChild;

    announce('Test announcement');

    expect(internalAnnouncer.textContent).toBe('');

    jest.runAllTimers();

    expect(internalAnnouncer.textContent).toBe('Test announcement');

    uninstall();
    portalElement.remove();
  });

  it('should write a message repeated in a row with a trailing no-break space, so the text differs', () => {
    const portalElement = document.createElement('div');

    install(portalElement);

    const internalAnnouncer = portalElement.firstChild as HTMLElement;
    const written: string[] = [];

    ['Invalid value', 'Invalid value', 'Invalid value', 'Saved', 'Saved'].forEach((message) => {
      announce(message);
      jest.runAllTimers();
      written.push(internalAnnouncer.textContent ?? '');
    });

    expect(written).toEqual(['Invalid value', 'Invalid value\u00A0', 'Invalid value', 'Saved', 'Saved\u00A0']);

    uninstall();
    portalElement.remove();
  });

  it('should never write an earlier message once a later one was announced within the timeout', () => {
    const portalElement = document.createElement('div');

    install(portalElement);

    const assertiveRegion = portalElement.querySelector('[aria-live="assertive"]');

    announce('First message');
    jest.advanceTimersByTime(50);
    announce('Second message');
    jest.advanceTimersByTime(50);

    expect(assertiveRegion.textContent).toBe('');

    jest.advanceTimersByTime(50);

    expect(assertiveRegion.textContent).toBe('Second message');

    uninstall();
    portalElement.remove();
  });

  it('should keep a pending message in one region when the other region announces', () => {
    const portalElement = document.createElement('div');

    install(portalElement);

    const assertiveRegion = portalElement.querySelector('[aria-live="assertive"]');
    const politeRegion = portalElement.querySelector('[aria-live="polite"]');

    announce('Assertive message');
    jest.advanceTimersByTime(50);
    announce('Polite message', 'polite');
    jest.runAllTimers();

    expect(assertiveRegion.textContent).toBe('Assertive message');
    expect(politeRegion.textContent).toBe('Polite message');

    uninstall();
    portalElement.remove();
  });

  it('should announce politely through the polite live region and leave the assertive one empty', () => {
    const portalElement = document.createElement('div');

    install(portalElement);

    const politeRegion = portalElement.querySelector('[aria-live="polite"]');
    const assertiveRegion = portalElement.querySelector('[aria-live="assertive"]');

    expect(politeRegion.getAttribute('aria-atomic')).toBe('true');

    announce('Polite announcement', 'polite');
    jest.runAllTimers();

    expect(politeRegion.textContent).toBe('Polite announcement');
    expect(assertiveRegion.textContent).toBe('');

    announce('Second polite announcement', 'polite');
    jest.runAllTimers();

    expect(politeRegion.textContent).toBe('Second polite announcement');

    uninstall();

    expect(portalElement.childElementCount).toBe(0);

    portalElement.remove();
  });

  it('should keep announcing politely while another instance that installed the announcer is gone', () => {
    const portalElement = document.createElement('div');

    install(portalElement);
    install(portalElement);
    uninstall();

    announce('Still here', 'polite');
    jest.runAllTimers();

    expect(portalElement.querySelector('[aria-live="polite"]').textContent).toBe('Still here');

    uninstall();
    portalElement.remove();
  });

  it('should move both regions to a remaining instance\'s portal when the instance holding them is gone', () => {
    const firstPortal = document.createElement('div');
    const secondPortal = document.createElement('div');

    document.body.append(firstPortal, secondPortal);
    install(firstPortal);
    install(secondPortal);

    uninstall(firstPortal);
    firstPortal.remove();

    expect(firstPortal.childElementCount).toBe(0);
    expect(secondPortal.childElementCount).toBe(2);

    announce('Collapsed row 1', 'polite');
    jest.runAllTimers();

    const politeRegion = secondPortal.querySelector('[aria-live="polite"]');

    expect(politeRegion.isConnected).toBe(true);
    expect(politeRegion.textContent).toBe('Collapsed row 1');

    uninstall(secondPortal);

    expect(secondPortal.childElementCount).toBe(0);

    secondPortal.remove();
  });

  it('should leave the regions in place when an instance that does not hold them is gone', () => {
    const firstPortal = document.createElement('div');
    const secondPortal = document.createElement('div');

    install(firstPortal);
    install(secondPortal);

    uninstall(secondPortal);

    expect(firstPortal.childElementCount).toBe(2);

    uninstall(firstPortal);

    expect(firstPortal.childElementCount).toBe(0);
  });

  it('should release nothing for a portal that never installed the announcer', () => {
    const installedPortal = document.createElement('div');
    const strayPortal = document.createElement('div');

    install(installedPortal);
    uninstall(strayPortal);

    expect(installedPortal.childElementCount).toBe(2);

    announce('Still announced', 'polite');
    jest.runAllTimers();

    expect(installedPortal.querySelector('[aria-live="polite"]').textContent).toBe('Still announced');

    uninstall(installedPortal);

    expect(installedPortal.childElementCount).toBe(0);
  });

  it('should not write a pending announcement into a region removed before the timeout', () => {
    const portalElement = document.createElement('div');

    install(portalElement);
    announce('Late announcement', 'polite');

    const politeRegion = portalElement.querySelector('[aria-live="polite"]');

    uninstall();
    jest.runAllTimers();

    expect(politeRegion.textContent).toBe('');

    portalElement.remove();
  });

  it('should count every announcement made into an installed region, in either politeness', () => {
    const portalElement = document.createElement('div');

    install(portalElement);

    const countBefore = getAnnouncementCount();

    announce('First');
    announce('Second', 'polite');

    expect(getAnnouncementCount()).toBe(countBefore + 2);

    uninstall();
    portalElement.remove();
  });

  it('should not count an announcement made while no region is installed', () => {
    const countBefore = getAnnouncementCount();

    announce('Nobody hears this', 'polite');

    expect(getAnnouncementCount()).toBe(countBefore);
  });

  it('should write an uncounted announcement without counting it', () => {
    const portalElement = document.createElement('div');

    install(portalElement);

    const countBefore = getAnnouncementCount();
    const handle = announce('Side effect', 'polite', { counted: false });

    jest.advanceTimersByTime(100);

    expect(handle).not.toBeNull();
    expect(getAnnouncementCount()).toBe(countBefore);
    expect(portalElement.textContent).toContain('Side effect');

    announce('Counted', 'polite', { counted: true });

    expect(getAnnouncementCount()).toBe(countBefore + 1);

    uninstall();
    portalElement.remove();
  });

  it('should report a message as pending until its region is written', () => {
    const portalElement = document.createElement('div');

    install(portalElement);

    expect(hasPendingAnnouncement('polite')).toBe(false);

    const handle = announce('Waiting', 'polite', { counted: false });

    expect(hasPendingAnnouncement('polite')).toBe(true);
    expect(hasPendingAnnouncement('assertive')).toBe(false);

    jest.advanceTimersByTime(100);

    expect(hasPendingAnnouncement('polite')).toBe(false);

    announce('Cancelled', 'polite');
    cancelAnnouncement(handle);

    expect(hasPendingAnnouncement('polite')).toBe(true);

    uninstall();
    portalElement.remove();
  });

  describe('cancelAnnouncement', () => {
    it('should drop the pending write of its own announcement', () => {
      const portalElement = document.createElement('div');

      install(portalElement);

      const politeRegion = portalElement.querySelector('[aria-live="polite"]');
      const handle = announce('Pending message', 'polite');

      cancelAnnouncement(handle);
      jest.runAllTimers();

      expect(politeRegion.textContent).toBe('');

      uninstall();
      portalElement.remove();
    });

    it('should leave a newer announcement in the same region alone', () => {
      const portalElement = document.createElement('div');

      install(portalElement);

      const politeRegion = portalElement.querySelector('[aria-live="polite"]');
      const olderHandle = announce('Older message', 'polite');

      announce('Newer message', 'polite');
      cancelAnnouncement(olderHandle);
      jest.runAllTimers();

      expect(politeRegion.textContent).toBe('Newer message');

      uninstall();
      portalElement.remove();
    });

    it('should leave a pending write in the other region alone', () => {
      const portalElement = document.createElement('div');

      install(portalElement);

      const assertiveRegion = portalElement.querySelector('[aria-live="assertive"]');
      const politeHandle = announce('Polite message', 'polite');

      announce('Assertive message');
      cancelAnnouncement(politeHandle);
      jest.runAllTimers();

      expect(assertiveRegion.textContent).toBe('Assertive message');

      uninstall();
      portalElement.remove();
    });

    it('should not change the announcement count', () => {
      const portalElement = document.createElement('div');

      install(portalElement);

      const handle = announce('Counted message', 'polite');
      const countAfterAnnounce = getAnnouncementCount();

      cancelAnnouncement(handle);

      expect(getAnnouncementCount()).toBe(countAfterAnnounce);

      uninstall();
      portalElement.remove();
    });

    it('should keep the text an announcement already wrote', () => {
      const portalElement = document.createElement('div');

      install(portalElement);

      const politeRegion = portalElement.querySelector('[aria-live="polite"]');
      const handle = announce('Written message', 'polite');

      jest.runAllTimers();
      cancelAnnouncement(handle);

      expect(politeRegion.textContent).toBe('Written message');

      uninstall();
      portalElement.remove();
    });

    it('should do nothing for a null handle', () => {
      expect(announce('Nobody hears this', 'polite')).toBeNull();
      expect(() => cancelAnnouncement(null)).not.toThrow();
    });
  });
});
