// Takes the README screenshot: the flow-field example with its panel open, at 2x.
// Run with `pnpm screenshot`; CI runs it after visual changes land on main.
import { chromium } from '@playwright/test';
import { createServer } from 'vite';
import { WEBGPU } from '../playwright.config.ts';

const OUT = 'docs/screenshot.jpg';

const server = await createServer({
  configFile: 'examples/vite.config.ts',
  logLevel: 'error',
  server: { port: 0 },
});
await server.listen();
const url = server.resolvedUrls?.local[0];
if (!url) throw new Error('screenshot: the examples server has no URL');

// The full browser, since the headless shell can't show a WebGPU canvas; SwiftShader gives
// WebGPU on machines without a GPU, such as CI runners.
const browser = await chromium.launch({ channel: 'chromium', args: WEBGPU });
try {
  const page = await browser.newPage({
    viewport: { width: 1200, height: 800 },
    deviceScaleFactor: 2,
    colorScheme: 'dark',
  });
  // Software WebGPU (no GPU here or on CI) keeps the frame rate with this many particles, so the
  // Performance section shows a page that keeps up.
  await page.goto(new URL('flow-field/?particles=20000', url).href);
  await page.locator('[data-vippa]').waitFor();
  // Only Scenes starts open; open General for its sliders and Performance for the frame monitor.
  for (const name of ['General', 'Performance']) {
    await page.locator('summary', { hasText: name }).first().click();
  }
  // Let the particles draw trails for a few seconds, so the picture isn't empty.
  await page.waitForTimeout(4000);
  await page.screenshot({ path: OUT, type: 'jpeg', quality: 85 });
  console.log(`screenshot: wrote ${OUT}`);
} finally {
  await browser.close();
  await server.close();
}
