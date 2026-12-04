import { chromium } from 'playwright';
const browser = await chromium.launch();
const page = await browser.newPage({ viewport: { width: 900, height: 600 } });
page.on('console', (m) => console.log(`[${m.type()}] ${m.text().slice(0, 300)}`));
page.on('pageerror', (e) => console.log(`[pageerror] ${e.message.slice(0, 400)}`));
await page.goto('file:///tmp/live-frame.html', { waitUntil: 'load' });
await page.waitForTimeout(800);
const state = await page.evaluate(() => ({
  root: (document.getElementById('dsh-root') || {}).innerHTML,
  dsh: typeof window.dsh,
  global: Object.keys(window.__DSH_CHAT_APP__ || {}),
}));
console.log(JSON.stringify(state).slice(0, 500));
await page.screenshot({ path: '/tmp/live-frame.png' });
await browser.close();
