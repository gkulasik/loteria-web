// One-off: capture README screenshots into docs/screenshots/.
// Run against the local preview server (npm run preview -- --port 4173).
import { chromium } from '@playwright/test';

const BASE = process.env.SHOT_BASE || 'http://localhost:4173';
const OUT = 'docs/screenshots';

const browser = await chromium.launch();
const ctx = await browser.newContext({
  viewport: { width: 420, height: 900 },   // phone-ish portrait
  deviceScaleFactor: 2,
});
const page = await ctx.newPage();

// 1. Start / idle screen
await page.goto(`${BASE}/?seed=42`, { waitUntil: 'networkidle' });
await page.waitForTimeout(400);
await page.screenshot({ path: `${OUT}/start.png` });

// 2. Running state — start a round, advance a few cards so the strip fills
await page.getByRole('button', { name: /Empezar|Start/ }).click();
for (let i = 0; i < 3; i++) {
  await page.keyboard.press('ArrowRight');
  await page.waitForTimeout(250);
}
await page.waitForTimeout(600);               // let image + strip settle
await page.screenshot({ path: `${OUT}/playing.png` });

// 3. Settings panel
await page.getByRole('button', { name: /Ajustes|Settings/ }).click();
await page.waitForTimeout(400);
await page.screenshot({ path: `${OUT}/settings.png` });

await browser.close();
console.log('captured start.png, playing.png, settings.png');
