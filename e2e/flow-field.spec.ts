import { expect, test } from '@playwright/test';

type Demo = { particles: number; paused: boolean; credit: string; seed: number; detail: number };
const demo = (page: import('@playwright/test').Page): Promise<Demo> =>
  page.evaluate(() => (window as unknown as { demo: Demo }).demo);

test('flow field: slider, key isolation, text and reset all', async ({ page }) => {
  // Few particles, so a machine without a GPU (like CI) keeps the page responsive.
  await page.goto('/flow-field/?particles=5000');
  // The page draws with WebGPU (SwiftShader where there's no GPU); without it, it shows a note.
  // `demo` is set once the page has its GPU device, or knows it has none.
  await page.waitForFunction(() => 'demo' in window);
  await expect(page.locator('#no-gpu')).toHaveCount(0);

  // Only Scenes starts open.
  await page.getByText('General', { exact: true }).click();
  const particles = page.locator('[data-control=number] input[type=range]').first();
  await particles.focus();
  for (let i = 0; i < 10; i++) await particles.press('ArrowRight');
  await expect.poll(async () => (await demo(page)).particles).toBe(15000);

  // Space, B, N and R are shortcuts; typing them in the panel must not trigger them.
  const before = await demo(page);
  const search = page.locator('.rg-search input');
  await search.click();
  await search.pressSequentially(' b n r');
  const after = await demo(page);
  expect(after.paused).toBe(false);
  expect(after.seed).toBe(before.seed);
  expect(after.detail).toBe(before.detail);
  await search.fill('');

  await page.getByText('Caption', { exact: true }).click();
  const credit = page.locator('[data-control=text] textarea');
  await credit.click();
  await credit.evaluate((el: HTMLTextAreaElement) => el.setSelectionRange(1e9, 1e9));
  await credit.pressSequentially('!');
  await expect.poll(async () => (await demo(page)).credit).toBe("Tyler Hobbs's Flow Fields!");

  await page.getByRole('button', { name: 'Reset all' }).click();
  await expect.poll(async () => (await demo(page)).particles).toBe(5000);
  await expect.poll(async () => (await demo(page)).credit).toBe("Tyler Hobbs's Flow Fields");

  // Outside the panel they work: N picks a new seed through its button, Space pauses.
  await page.locator('#stage').click();
  const seed = (await demo(page)).seed;
  for (let i = 0; i < 5 && (await demo(page)).seed === seed; i++) await page.keyboard.press('n');
  expect((await demo(page)).seed).not.toBe(seed);
  await page.keyboard.press(' ');
  expect((await demo(page)).paused).toBe(true);
});
