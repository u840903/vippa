import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { playwright } from '@vitest/browser-playwright';
import { defineConfig } from 'vitest/config';

// Playwright's Firefox build cannot resolve the macOS user app-data folder on
// some hosts and exits with "Could not find profile folder." Pointing
// MOZ_APP_DATA at a throwaway directory lets it start on every platform.
const firefox = playwright({
  launchOptions: {
    env: { ...process.env, MOZ_APP_DATA: mkdtempSync(join(tmpdir(), 'vippa-firefox-')) },
  },
});

export default defineConfig({
  test: {
    include: ['test/**/*.test.ts'],
    browser: {
      enabled: true,
      provider: playwright(),
      headless: true,
      // A desktop window: below 600px wide a floating panel is a sheet (test/sheet.test.ts).
      viewport: { width: 1280, height: 800 },
      instances: [
        // WebGPU, for the Performance section's real-device test; headless Chromium needs the flag.
        {
          browser: 'chromium',
          provider: playwright({ launchOptions: { args: ['--enable-unsafe-webgpu'] } }),
        },
        { browser: 'firefox', provider: firefox },
        { browser: 'webkit' },
      ],
    },
  },
});
