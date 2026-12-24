import { createRequire } from 'node:module';
import fs from 'node:fs';
import path from 'node:path';

const require = createRequire(import.meta.url);
const { chromium } = require('/opt/muse/assets/spaces/ts-runtime/dist/node_modules/playwright');
const base = process.env.CHESSLAB_BASE || 'http://127.0.0.1:8765';
const outDir = path.resolve(import.meta.dirname, '../screenshots/quality');
fs.mkdirSync(outDir, { recursive: true });

const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH || `${process.env.HOME}/.cache/ms-playwright/chromium_headless_shell-1260/chrome-headless-shell-linux64/chrome-headless-shell`, args: ['--no-sandbox'] });
const failures = [];
const pages = [
  ['index', '/'], ['tools', '/tools.html'], ['game', '/game.html'],
  ['detective', '/detective.html'], ['links', '/links.html'],
];

for (const [name, route] of pages) {
  for (const [device, viewport] of [['desktop', { width: 1280, height: 900 }], ['mobile', { width: 390, height: 844 }]]) {
    const page = await browser.newPage({ viewport });
    const errors = [];
    page.on('response', (res) => { if (res.status() >= 400 && !(base.includes('127.0.0.1') && res.url().includes('/api/'))) errors.push(`HTTP ${res.status()} ${res.url()}`); });
    page.on('pageerror', (error) => { if (!(base.includes('127.0.0.1') && /Failed to fetch|HTTP 503/.test(error.message))) errors.push(`pageerror: ${error.message}`); });
    page.on('console', (message) => {
      if (message.type() === 'error' && !message.text().includes('Failed to load resource')) errors.push(`console: ${message.text()}`);
    });
    const response = await page.goto(base + route, { waitUntil: 'domcontentloaded', timeout: 30000 });
    await page.waitForTimeout(1200);
    const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
    await page.screenshot({ path: path.join(outDir, `${name}-${device}.png`), fullPage: false });
    console.log(`${name} ${device}: HTTP ${response?.status()} overflow=${overflow} errors=${errors.length}`);
    if (!response?.ok()) failures.push(`${name} ${device} HTTP ${response?.status()}`);
    if (overflow > 2) failures.push(`${name} ${device} horizontal overflow ${overflow}px`);
    for (const error of errors) failures.push(`${name} ${device} ${error}`);
    await page.close();
  }
}

// 핵심 상호작용: 탭, 다크 모드, 분석 보드, 퍼즐 힌트/정답, 링크 필터.
{
  const page = await browser.newPage({ viewport: { width: 390, height: 844 } });
  const errors = [];
  page.on('response', (res) => { if (res.status() >= 400 && !(base.includes('127.0.0.1') && res.url().includes('/api/'))) errors.push(`HTTP ${res.status()} ${res.url()}`); });
    page.on('pageerror', (error) => { if (!(base.includes('127.0.0.1') && /Failed to fetch|HTTP 503/.test(error.message))) errors.push(error.message); });
  await page.goto(`${base}/tools.html#prep`, { waitUntil: 'domcontentloaded' });
  await page.waitForTimeout(800);
  if (!(await page.locator('#panel-prep').evaluate((el) => el.classList.contains('on')))) failures.push('tools #prep tab did not open');
  await page.locator('#themeToggle').click();
  if ((await page.evaluate(() => document.documentElement.dataset.theme)) !== 'dark') failures.push('dark mode toggle failed');
  await page.locator('[data-tab="analysis"]').click();
  await page.waitForTimeout(500);
  const squares = await page.locator('#aBoard .sq').count();
  if (squares !== 64) failures.push(`analysis board squares=${squares}`);
  await page.locator('[data-tab="train"]').click();
  await page.waitForTimeout(2500);
  const hint = page.locator('#pHint');
  if (await hint.count()) {
    await hint.click();
    await page.waitForTimeout(300);
    const text = await page.locator('#pMsg').innerText().catch(() => '');
    if (!text.trim()) failures.push('puzzle hint produced no message');
  }
  for (const error of errors) failures.push(`tools interaction ${error}`);
  await page.screenshot({ path: path.join(outDir, 'tools-interaction-mobile.png') });
  await page.close();
}
{
  const page = await browser.newPage({ viewport: { width: 390, height: 844 } });
  await page.goto(`${base}/links.html`, { waitUntil: 'domcontentloaded' });
  await page.locator('[data-link-filter="대회"]').click();
  const visible = await page.locator('[data-category]:visible').count();
  if (visible !== 1) failures.push(`links filter visible sections=${visible}`);
  await page.close();
}

await browser.close();
if (failures.length) {
  console.error('\nFAILURES\n' + failures.join('\n'));
  process.exit(1);
}
console.log('\nBrowser audit passed');
