import { defineConfig, devices } from '@playwright/test';
import base from './playwright.config';
import type { TestOptions } from './fixtures/test';

/**
 * The wrapper specs: `e2e/wrappers/<framework>/`, one project per framework, on Chromium, the main theme, and the
 * plain UMD bundle.
 *
 * A separate config because these specs load the built wrapper (`wrappers/<framework>/dist`), which the jobs of
 * `playwright.config.ts` do not have. That config and the engines config leave the folder out. CI runs this one in
 * `.github/workflows/integration.yml`, where the wrapper is built. Everything else (the server and its port, the
 * timeouts, the flake settings, the reporters) is inherited.
 *
 *   npm run build --prefix handsontable && npm run build --prefix wrappers/react-wrapper
 *   npx playwright test --config playwright-wrappers.config.ts
 */
export default defineConfig<TestOptions>({
  ...base,
  projects: [
    {
      name: 'wrapper-react',
      testDir: 'e2e/wrappers/react',
      use: { ...devices['Desktop Chrome'], theme: 'main', bundle: 'umd' },
    },
  ],
});
