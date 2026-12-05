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
const env = { ...process.env, AUDIT_TRAIL_PORT: String(port), HOME: fs.mkdtempSync(path.join(os.tmpdir(), 'aat-shell-home-')), STANDALONE_ENV: '/nonexistent/none', SHELF_URL: 'https://shelf.example/launcher' };
delete env.AUDIT_TRAIL_BIND;
const server = spawn(process.execPath, ['server/src/index.js'], { cwd: root, env, stdio: 'ignore' });
let browser;
try {
  let ready = false;
  for (let i = 0; i < 100 && !ready; i++) {
    try { ready = (await fetch(`${base}/api/health`)).ok; } catch { await new Promise((resolve) => setTimeout(resolve, 100)); }
  }
  assert.ok(ready, 'isolated production server starts');
  assert.equal((await (await fetch(`${base}/api/info`)).json()).source, 'mock');
  const exec = process.env.E2E_CHROMIUM;
  assert.ok(!exec || fs.existsSync(exec), `E2E_CHROMIUM exists: ${exec}`);
  browser = await chromium.launch({ executablePath: exec || undefined });
  const context = await browser.newContext({ viewport: { width: 375, height: 900 }, bypassCSP: false });
  await context.setExtraHTTPHeaders({ 'Cache-Control': 'no-cache' });
  await context.route('**/assets/*', async (route) => {
    const response = await route.fetch();
    await route.fulfill({ response, headers: { ...response.headers(), 'cache-control': 'no-store' } });
  });
  const page = await context.newPage();
  await page.addInitScript(() => sessionStorage.setItem('aat-mode-seen-mock', '1'));
  await page.route('**/api/shelf*', async (route) => {
    await route.fulfill({ json: { shelfUrl: 'https://shelf.example/launcher', demos: [{ id: 'agent-audit-trail-lab', verification: { status: 'verified', label: 'Verified', source: 'shelf' } }] } });
  });
  await page.goto(`${base}/?from=customer-agent&uc=UC20`, { waitUntil: 'networkidle' });
  const menu = page.getByTestId('menu-button');
  const sheet = page.getByTestId('menu-sheet');
  const menuViews = page.getByTestId('menu-sheet').locator('[data-testid="sheet-views"]');
  await menu.click();
  await page.locator('.sheet .verify[data-status="verified"]').waitFor({ state: 'attached' });
  await page.keyboard.press('Escape');
  for (const width of [1600, 1280, 1200, 1100, 901, 900, 899, 768, 601, 600, 375]) {
    if (await menu.getAttribute('aria-expanded') === 'true') { await menu.focus(); await page.keyboard.press('Escape'); await sheet.waitFor({ state: 'detached' }); }
    await page.setViewportSize({ width, height: 900 });
    await page.waitForFunction(() => document.querySelector('[data-testid="menu-button"]')?.getAttribute('aria-expanded') === 'false');
    await page.waitForFunction(() => document.querySelector('.shell-bar')?.getBoundingClientRect().height > 0);
    const desktop = width >= 900;
    assert.equal(await page.getByRole('navigation', { name: 'Views', exact: true }).isVisible(), desktop, `desktop views at ${width}`);
    for (const id of ['mode-mock', 'mode-real']) assert.equal(await page.getByTestId(id).isVisible(), true, `${id} remains visible at ${width}`);
    for (const id of ['presenter', 'help-link', 'view-menu']) assert.equal(await page.getByTestId(id).isVisible(), width >= 600, `${id} visibility at ${width}`);
    assert.equal(await menu.isVisible(), true, `Menu stays reachable at ${width}`);
    assert.equal(await page.locator('.page > .return-link--strip button').count(), 1, 'full Back action stays available in the content');
    assert.equal(await page.locator('.top-menu__row > .shelf-link').isVisible(), width >= 900, 'direct Shelf appears with the desktop navigation');
    await menu.click();
    await sheet.waitFor({ state: 'visible' });
    for (const name of ['Present', 'Talk track', 'Help', 'Reset']) assert.equal(await sheet.getByRole('button', { name, exact: true }).isVisible(), true, `${name} stays reachable through Menu`);
    assert.equal(await sheet.getByRole('button', { name: /^\d+\.\d+\.\d+$/, exact: true }).isVisible(), true, 'version stays reachable through Menu');
    if (!desktop) {
      assert.equal(await menuViews.getByRole('link').count(), 6, 'all six views are reachable through compact Menu');
      await sheet.locator(':scope > .shelf-link').waitFor({ state: 'visible' });
      assert.equal(await sheet.locator(':scope > .shelf-link').isVisible(), true, 'Shelf stays reachable through compact Menu');
      assert.equal(await sheet.locator('.return-link--header').isVisible(), true, 'Back stays reachable through compact Menu');
      await sheet.locator('.verify[data-status="verified"]').waitFor({ state: 'visible' });
      assert.equal(await sheet.locator('.verify[data-status="verified"]').count(), 1, 'Verified is visible when the sheet opens');
      assert.equal(await sheet.locator('select[aria-label="Cast"]').count(), 1, 'one accessible sheet Cast selector');
      assert.equal(await sheet.locator('select[aria-label="Cast"]').evaluate((el) => el.labels.length === 1 && el.labels[0].contains(el)), true, 'the visible Cast label controls its select');
      assert.equal(await page.locator('[id]').evaluateAll((els) => { const ids = els.map((el) => el.id); return new Set(ids).size !== ids.length; }), false, 'no duplicate IDs while the two child slots are rendered');
    }
    await menu.focus();
    await page.keyboard.press('Escape');
    await sheet.waitFor({ state: 'detached' });
    assert.equal(await menu.getAttribute('aria-expanded'), 'false', 'sheet Escape closes Menu');
    assert.equal(await page.evaluate(() => document.activeElement?.getAttribute('data-testid')), 'menu-button', 'sheet Escape restores toggle focus');
    assert.equal(await page.locator('[id]').evaluateAll((els) => { const ids = els.map((el) => el.id); return new Set(ids).size !== ids.length; }), false, 'no duplicate IDs after Menu closes');
    for (const id of ['mode-header', 'mode-badge']) assert.ok(await page.getByTestId(id).evaluate((el) => getComputedStyle(el).display !== 'none' && getComputedStyle(el).visibility !== 'hidden'), `${id} accessible at ${width}`);
    const layout = await page.evaluate(() => ({ scroll: document.documentElement.scrollWidth, height: document.querySelector('.shell-bar').getBoundingClientRect().height }));
    assert.equal(layout.scroll, width, `no shell overflow at ${width}`);
    assert.ok(layout.height <= 64, `single-row shell at ${width}: ${layout.height}`);
    await page.screenshot({ path: process.env.SHELL_SHOTS ? `${process.env.SHELL_SHOTS}/shell-${width}.png` : path.join(os.tmpdir(), `aat-shell-${width}.png`) });
    console.log(`PASS shell height ${layout.height}px, no page overflow at ${width}px; Menu Escape focused the toggle and left no sheet`);
  }
  await page.setViewportSize({ width: 1600, height: 900 });
  await page.locator('.app').evaluate((el) => { const frame = document.createElement('div'); frame.style.width = '900px'; frame.style.margin = '0 auto'; el.before(frame); frame.append(el); });
  const framed = await page.evaluate(() => ({ viewport: innerWidth, shell: document.querySelector('.shell-bar').getBoundingClientRect().width }));
  assert.ok(framed.shell < 1200, `framed header is narrower than its viewport: ${JSON.stringify(framed)}`);
  assert.equal(await page.getByRole('navigation', { name: 'Views', exact: true }).isVisible(), true, 'direct views remain in a 900px shell container');
  for (const id of ['presenter', 'help-link', 'view-menu']) assert.equal(await page.getByTestId(id).isVisible(), true, `${id} remains direct in a 900px shell container`);
  assert.equal(await page.evaluate(() => document.documentElement.scrollWidth), 1600, 'framed header has no page overflow');
  await menu.click();
  assert.equal(await menu.isVisible(), true, 'Menu is visible in the full-width shell container');
  assert.equal(await sheet.isVisible(), true, 'Menu opens in the framed shell container');
  await page.keyboard.press('Escape');
  await page.screenshot({ path: process.env.SHELL_SHOTS ? `${process.env.SHELL_SHOTS}/shell-framed.png` : path.join(os.tmpdir(), 'aat-shell-framed.png') });
  await page.locator('.app').evaluate((el) => { const frame = el.parentElement; frame.before(el); frame.remove(); });
  await page.setViewportSize({ width: 375, height: 900 });
  for (const width of [899, 768, 601, 600, 375]) {
    await page.setViewportSize({ width, height: 900 });
    await menu.click();
    await sheet.getByRole('link', { name: 'Events', exact: true }).click();
    assert.equal(await menu.getAttribute('aria-expanded'), 'false', `compact navigation closes Menu at ${width}`);
    assert.equal(await page.evaluate(() => document.activeElement?.getAttribute('data-testid')), 'menu-button', `compact navigation restores Menu focus at ${width}`);
    assert.equal(await page.getByRole('navigation', { name: 'Views', exact: true, includeHidden: true }).getByRole('link', { name: 'Events', exact: true, includeHidden: true }).getAttribute('aria-current'), 'page', 'compact navigation selects Events');
  }
  await page.setViewportSize({ width: 375, height: 900 });
  if (!(await sheet.isVisible())) await menu.click();
  const cast = menuViews.locator('select[aria-label="Cast"]');
  await cast.selectOption('retail');
  await page.waitForFunction(() => document.querySelector('#vertical-select')?.value === 'retail');
  await menuViews.getByRole('link', { name: 'Events', exact: true }).click();
  await page.getByTestId('event-row').first().waitFor();
  if (!(await sheet.isVisible())) await menu.click();
  await page.getByTestId('sheet-font-L').click();
  await page.getByTestId('menu-sheet').getByRole('button', { name: 'A−, smaller text', exact: true }).click();
  assert.equal(await page.getByTestId('sheet-font-M').getAttribute('aria-pressed'), 'true');
  await page.getByTestId('sheet-font-L').click();
  await page.keyboard.press('Escape');
  await page.setViewportSize({ width: 1600, height: 900 });
  await page.getByTestId('view-menu').click();
  await page.getByTestId('view-font-M').click();
  await page.getByTestId('view-font-L').click();
  await page.keyboard.press('Escape');
  for (const width of [1600, 1280, 1200, 1100, 901, 900, 899, 768, 601, 600, 375]) {
    await page.setViewportSize({ width, height: 900 });
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth), width, `largest standard text size has no page overflow at ${width}`);
    console.log(`PASS largest standard text size, no page overflow at ${width}px`);
  }
  await page.setViewportSize({ width: 1600, height: 900 });
  await page.getByTestId('view-menu').click();
  await page.getByTestId('view-font-M').click();
  await page.keyboard.press('Escape');
  await page.keyboard.press('p');
  await page.waitForFunction(() => parseFloat(getComputedStyle(document.querySelector('[data-testid="scenario-story"]')).fontSize) === 18);
  for (const width of [1600, 1280, 1200, 1100, 901, 900, 899, 768, 601, 600, 375]) {
    await page.setViewportSize({ width, height: 900 });
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth), width, `presenter Medium has no page overflow at ${width}`);
  }
  await page.setViewportSize({ width: 1600, height: 900 });
  await page.keyboard.press('p');
  await page.getByTestId('view-menu').click();
  await page.getByTestId('view-font-S').click();
  await page.waitForFunction(() => getComputedStyle(document.documentElement).getPropertyValue('--fs').trim() === '14px');
  await page.keyboard.press('Escape');
  const textBelowFloor = (root) => [...root.querySelectorAll('*')].filter((el) => {
    const s = getComputedStyle(el);
    return el.offsetParent !== null && el.textContent.trim() && [...el.childNodes].some((n) => n.nodeType === Node.TEXT_NODE && n.textContent.trim()) && s.display !== 'none' && s.visibility !== 'hidden' && parseFloat(s.fontSize) < 13;
  }).map((el) => ({ element: el.tagName, className: el.className, px: getComputedStyle(el).fontSize }));
  const pageTooSmall = await page.locator('.app').evaluate(textBelowFloor);
  assert.deepEqual(pageTooSmall, [], 'all page small text is at least 13px computed');
  await page.getByTestId('help-link').click();
  await page.getByRole('dialog', { name: 'Help', exact: true }).waitFor();
  const helpTooSmall = await page.getByTestId('help-dialog').evaluate(textBelowFloor);
  assert.deepEqual(helpTooSmall, [], 'all Help text is at least 13px computed');
  await page.keyboard.press('Escape');
  await page.getByRole('navigation', { name: 'Views', exact: true }).getByRole('link', { name: 'Events', exact: true }).click();
  await page.getByTestId('event-row').first().waitFor();
  await page.getByTestId('event-row').first().getByRole('button').click();
  await page.getByTestId('raw-event').waitFor();
  const rawTooSmall = await page.getByTestId('raw-event').evaluate(textBelowFloor);
  assert.deepEqual(rawTooSmall, [], 'all raw Form text is at least 13px computed');
  await page.getByRole('navigation', { name: 'Views', exact: true }).getByRole('link', { name: 'Story', exact: true }).click();
  await page.getByTestId('view-menu').click();
  await page.getByTestId('view-font-M').click();
  await page.keyboard.press('Escape');
  await menu.click();
  await sheet.getByRole('button', { name: /^\d+\.\d+\.\d+$/, exact: true }).click();
  const notes = page.getByRole('dialog', { name: /^Release notes for version/ });
  await notes.waitFor({ state: 'visible' });
  assert.ok(await notes.isVisible(), 'release notes opens');
  const notesBox = await notes.boundingBox();
  assert.ok(notesBox.width >= 280 && notesBox.height >= 80 && notesBox.width <= 1600 && notesBox.height <= 900, `release notes has a usable viewport-sized surface: ${JSON.stringify(notesBox)}`);
  await page.screenshot({ path: process.env.SHELL_SHOTS ? `${process.env.SHELL_SHOTS}/release-notes.png` : path.join(os.tmpdir(), 'aat-release-notes.png'), fullPage: false });
  await page.keyboard.press('Escape');
  await page.locator('.shell-brand h1').evaluate((el) => { el.textContent = 'Customer Agent Audit Trail Brand Name With Sixty Characters Max'; });
  for (const width of [1280, 1100, 901, 900]) {
    await page.setViewportSize({ width, height: 900 });
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth), width, `60-character brand has no overflow at ${width}`);
    assert.ok(await page.locator('.shell-brand h1').evaluate((el) => el.scrollWidth > el.clientWidth && getComputedStyle(el).textOverflow === 'ellipsis'), 'long brand ellipsizes within its allocated space');
  }
  await page.locator('.shell-brand h1').evaluate((el) => { el.textContent = 'Agent Audit Trail'; });
  await page.setViewportSize({ width: 1280, height: 900 });
  await page.keyboard.press('p');
  await page.getByTestId('view-menu').click();
  await page.getByTestId('menu-button').evaluate((button) => button.click());
  assert.equal(await page.getByTestId('view-pop').isVisible(), true, 'View and Menu can both be open before keyboard dismissal');
  assert.equal(await menu.getAttribute('aria-expanded'), 'true', 'Menu is open beneath View');
  await page.keyboard.press('Escape');
  await page.waitForFunction(() => document.activeElement?.getAttribute('data-testid') === 'view-menu');
  assert.equal(await page.getByTestId('view-pop').count(), 0, 'one Escape closes View');
  assert.equal(await menu.getAttribute('aria-expanded'), 'true', 'one Escape leaves Menu open beneath View');
  await page.keyboard.press('Escape');
  await page.waitForFunction(() => document.activeElement?.getAttribute('data-testid') === 'menu-button');
  assert.equal(await menu.getAttribute('aria-expanded'), 'false', 'the next Escape closes Menu');
  await menu.click();
  await page.getByTestId('help-link').click();
  await page.getByRole('dialog', { name: 'Help', exact: true }).waitFor();
  await page.keyboard.press('Escape');
  await page.getByRole('dialog', { name: 'Help', exact: true }).waitFor({ state: 'detached' });
  await page.waitForFunction(() => document.activeElement?.getAttribute('data-testid') === 'help-link');
  assert.equal(await menu.getAttribute('aria-expanded'), 'true', 'Help Escape leaves Menu underneath');
  assert.equal(await page.locator('.app--presenter').count(), 1, 'Help Escape leaves presenter mode on');
  await page.keyboard.press('Escape');
  assert.equal(await menu.getAttribute('aria-expanded'), 'false', 'the next Escape closes Menu');
  assert.equal(await page.locator('.app--presenter').count(), 1, 'Menu Escape leaves presenter mode on');
  await page.getByTestId('view-menu').click();
  // Open the Menu-only Talk control without a pointer-outside event, retaining View.
  await page.getByTestId('menu-button').evaluate((button) => button.click());
  await page.getByTestId('menu-sheet').getByRole('button', { name: 'Talk track', exact: true }).evaluate((button) => button.click());
  await page.getByRole('dialog', { name: 'Talk track', exact: true }).waitFor();
  assert.equal(await page.getByTestId('view-pop').isVisible(), true, 'Talk opens with View underneath');
  await page.keyboard.press('Escape');
  await page.getByRole('dialog', { name: 'Talk track', exact: true }).waitFor({ state: 'detached' });
  assert.equal(await page.locator('.app--presenter').count(), 1, 'Talk Escape leaves presenter mode on');
  assert.equal(await page.getByTestId('view-pop').isVisible(), true, 'Talk Escape leaves only the underlying View surface');
  await page.waitForFunction(() => document.activeElement?.getAttribute('data-testid') === 'menu-button');
  await page.setViewportSize({ width: 768, height: 900 });
  assert.equal(await page.getByTestId('view-pop').isVisible(), true, 'the View beneath Talk remains open before the compact transition');
  await page.setViewportSize({ width: 375, height: 900 });
  await page.keyboard.press('Escape');
  await page.waitForFunction(() => document.activeElement?.getAttribute('data-testid') === 'menu-button');
  assert.equal(await page.getByTestId('view-pop').count(), 0, 'Escape after a compact resize closes View without hidden focus');
  await page.keyboard.press('p');
  for (const name of ['Present', 'Help', 'Talk track', 'Reset']) {
    await menu.click();
    await sheet.getByRole('button', { name, exact: true }).click();
    if (name === 'Help' || name === 'Talk track') {
      await page.waitForFunction(() => document.activeElement?.closest('[role="dialog"]') !== null);
      assert.equal(await page.getByRole('dialog').evaluate((dialog) => document.activeElement?.matches('.fd-btn[title="Close"]')), true, `compact ${name} dialog receives Close focus`);
      await page.keyboard.press('Escape');
      await page.getByRole('dialog').waitFor({ state: 'detached' });
    }
    await page.waitForFunction(() => document.activeElement?.getAttribute('data-testid') === 'menu-button');
    assert.equal(await menu.getAttribute('aria-expanded'), 'false', `compact ${name} closes Menu and restores focus after its action`);
  }
  await page.keyboard.press('p');
  console.log('PASS return link, configured Shelf, unique Cast, accessibility mode text, small text and release notes');
  console.log('PASS compact navigation/action focus, modal precedence, and 60-character brand at every required desktop width');
} finally {
  if (browser) await browser.close();
  server.kill();
}
