/**
 * How the local hooks (pre-push, the Claude Stop hook) run a list of Playwright specs.
 */

/**
 * Splits specs into the Playwright commands that run them: the default theme's project for the functional suite,
 * and `playwright-wrappers.config.ts` for `e2e/wrappers/`, which the functional projects leave out. A wrapper spec
 * loads the built wrapper, so build the wrapper first.
 *
 * @param {string[]} specs Spec paths relative to `tests/`.
 * @returns {Array<{ args: string[], specs: string[] }>} The arguments of `playwright test`, with the specs each
 *   command runs.
 */
export function playwrightRuns(specs) {
  const isWrapperSpec = spec => spec.startsWith('e2e/wrappers/');

  return [
    { flags: ['--project=e2e-main'], specs: specs.filter(spec => !isWrapperSpec(spec)) },
    { flags: ['--config', 'playwright-wrappers.config.ts'], specs: specs.filter(isWrapperSpec) },
  ]
    .filter(run => run.specs.length > 0)
    .map(run => ({ args: [...run.flags, ...run.specs], specs: run.specs }));
}
