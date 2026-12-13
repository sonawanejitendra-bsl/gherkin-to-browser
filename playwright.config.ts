// Playwright loads this first. It selects a single browser and the safe QA reporter.
import { defineConfig } from '@playwright/test';
import { randomUUID } from 'node:crypto';
import { settings as s, local } from './src/settings.ts';

// Workers inherit this ID, so one overnight batch produces one report.
const id = process.env.QA_RUN_ID ??= randomUUID();
if (!/^[a-f0-9-]{36}$/.test(id)) throw Error('Invalid run ID');

export default defineConfig({
  testDir: './tests', testMatch: 'batch.spec.ts',
  workers: s.BROWSER_COUNT, fullyParallel: s.BROWSER_COUNT > 1,
  // A test failure must neither replay the scenario nor cancel its neighbours.
  retries: 0, maxFailures: 0, timeout: s.SCENARIO_TIMEOUT_SEC * 1000,
  reporter: [['./src/reporter.ts']],
  outputDir: `test-results/${id}`, preserveOutput: 'never',
  // Browser evidence is controlled by evidence.ts only.
  use: {
    browserName: 'chromium', channel: s.BROWSER === 'edge' ? 'msedge' : 'chrome',
    headless: s.HEADLESS, ignoreHTTPSErrors: !local && s.ALLOW_HTTPS_ERRORS,
    serviceWorkers: 'block', acceptDownloads: false,
    trace: 'off', video: 'off', screenshot: 'off'
  }
});
