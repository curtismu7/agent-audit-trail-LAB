import assert from 'node:assert/strict';
import fs from 'node:fs';
import net from 'node:net';
import os from 'node:os';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { chromium } from 'playwright';

const root = path.resolve(import.meta.dirname, '..');
const isFree = (p) => new Promise((resolve) => { const s = net.createServer(); s.once('error', () => resolve(false)); s.listen(p, '127.0.0.1', () => s.close(() => resolve(true))); });
let port;
for (const candidate of [6649, 6648, 6647]) if (await isFree(candidate)) { port = candidate; break; }
assert.ok(port, 'a free isolated test port');
const base = `http://127.0.0.1:${port}`;
const env = { ...process.env, AUDIT_TRAIL_PORT: String(port), HOME: fs.mkdtempSync(path.join(os.tmpdir(), 'aat-shell-home-')), STANDALONE_ENV: '/nonexistent/none' };
delete env.AUDIT_TRAIL_BIND;
delete env.SHELF_URL;
const server = spawn(process.execPath, ['server/src/index.js'], { cwd: root, env, stdio: 'ignore' });
let browser;
try {
 let ready = false;
 for (let i = 0; i < 100 && !ready; i++) {
  try { ready = (await fetch(`${base}/api/health`)).ok; } catch { await new Promise((resolve) => setTimeout(resolve, 100)); }
 }
 assert.ok(ready, 'isolated production server starts');
 assert.equal((await (await fetch(`${base}/api/info`)).json()).source, 'mock');
 browser = await chromium.launch({ executablePath: process.env.E2E_CHROMIUM || undefined });
 const page = await browser.newPage({ viewport: { width: 1600, height: 900 } });
 await page.addInitScript(() => sessionStorage.setItem('aat-mode-seen-mock', '1'));
 await page.goto(base, { waitUntil: 'networkidle' });
 for (const width of [1600, 1280, 900, 768, 375]) {
  await page.setViewportSize({ width, height: 900 });
  await page.waitForFunction(() => document.querySelector('.shell-bar')?.getBoundingClientRect().height <= 64);
  const layout = await page.evaluate(() => ({ width: document.documentElement.clientWidth, scroll: document.documentElement.scrollWidth, height: document.querySelector('.shell-bar').getBoundingClientRect().height }));
  assert.equal(layout.scroll, width, `no shell overflow at ${width}`);
  assert.ok(layout.height <= 64, `single-row shell at ${width}: ${layout.height}`);
  console.log(`PASS shell height ${layout.height}px, no page overflow at ${width}px`);
 }
 await page.getByTestId('menu-button').click();
 const sheet = page.getByTestId('menu-sheet');
 const cast = sheet.getByRole('combobox', { name: 'Cast', exact: true });
 assert.equal(await cast.count(), 1, 'one accessible sheet Cast selector');
 await cast.selectOption('retail');
 await page.waitForFunction(() => document.querySelector('#vertical-select')?.value === 'retail');
 assert.equal(await sheet.getByRole('link', { name: 'Events', exact: true }).count(), 1);
 await sheet.getByRole('link', { name: 'Events', exact: true }).click();
 await page.getByTestId('event-row').first().waitFor();
 if (!(await page.getByTestId('menu-sheet').isVisible())) await page.getByTestId('menu-button').click();
 await page.getByTestId('sheet-font-L').click({ timeout: 5000 });
 await page.setViewportSize({ width: 1600, height: 900 });
 assert.equal(await page.getByTestId('sheet-font-L').getAttribute('aria-pressed'), 'true');
 await page.getByTestId('menu-sheet').getByRole('button', { name: 'A−, smaller text', exact: true }).click();
 assert.equal(await page.getByTestId('sheet-font-M').getAttribute('aria-pressed'), 'true');
 await page.getByTestId('sheet-font-L').click();
 await page.keyboard.press('Escape');
 await page.getByTestId('view-menu').click();
 await page.getByTestId('view-font-M').click();
 await page.getByTestId('view-font-L').click();
 await page.getByTestId('view-font-M').click();
 await page.setViewportSize({ width: 1600, height: 900 });
 assert.equal(await page.getByTestId('view-menu').isVisible(), true, 'View is available at 1600px');
 await page.keyboard.press('Escape');
 await page.setViewportSize({ width: 1280, height: 900 });
 await page.waitForFunction(() => document.querySelector('[data-testid="menu-button"]')?.getBoundingClientRect().width > 0);
 await page.getByTestId('view-menu').click();
 await page.getByTestId('view-font-L').click();
 assert.equal(await page.evaluate(() => document.documentElement.style.getPropertyValue('--fs')), '18px', 'largest standard text size is selected');
 await page.keyboard.press('Escape');
 for (const width of [1600, 1280, 375]) {
  await page.setViewportSize({ width, height: 900 });
  assert.equal(await page.evaluate(() => document.documentElement.scrollWidth), width, `largest standard text size has no page overflow at ${width}`);
  console.log(`PASS largest standard text size, no page overflow at ${width}px`);
 }
 console.log('PASS Cast/navigation and text-size controls');
} finally {
 if (browser) await browser.close();
 server.kill();
}
