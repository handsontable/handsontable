import { el, type RenderScreen } from './common';

/**
 * Welcome (first run only): what a pivot table is, and that nothing changes until the end.
 *
 * @param {HTMLElement} root The element to fill.
 * @param {ScreenView} view The view of the screen.
 */
export const renderWelcome: RenderScreen = (root, view) => {
  root.replaceChildren(
    el(view, 'p', 'welcome-text', view.words.welcomeIntro),
    el(view, 'p', 'welcome-text', view.words.welcomeSteps),
  );
};
