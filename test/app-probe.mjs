/**
 * Open the live app, list what the sidebar offers, and screenshot.
 * Usage: node test/app-probe.mjs [sessionTitle]
 */
import { chromium } from 'playwright';

const title = process.argv[2];
const browser = await chromium.launch();
const page = await browser.newPage({ viewport: { width: 1400, height: 900 } });
const logs = [];
page.on('console', (message) => {
  const text = message.text();
  if (/chat-app|chat_app|slot entry crashed/.test(text)) logs.push(`[${message.type()}] ${text.slice(0, 400)}`);
});
page.on('pageerror', (error) => logs.push(`[pageerror] ${error.message.slice(0, 300)}`));

await page.goto('http://127.0.0.1:3080/', { waitUntil: 'load' });
await page.waitForTimeout(2500);

if (title !== undefined) {
  const row = page.getByText(title, { exact: false }).first();
  if (await row.count()) {
    await row.click();
    await page.waitForTimeout(1500);
  } else {
    console.log('no row matching', title);
  }
}

const body = await page.evaluate(() => document.body.innerText.slice(0, 1200));
console.log('-- body --');
console.log(body);
console.log('-- logs --');
for (const line of logs) console.log(line);

const frames = page.frames().filter((frame) => frame.url().startsWith('about:srcdoc') || frame.url().startsWith('blob:'));
console.log('-- iframes --', frames.length);
for (const frame of frames) {
  const info = await frame.evaluate(() => ({ text: document.body ? document.body.innerText.slice(0, 120) : '', bg: getComputedStyle(document.body).backgroundColor })).catch((error) => ({ error: error.message }));
  console.log(JSON.stringify(info));
}

const shot = process.argv[3] ?? '/tmp/app.png';
await page.screenshot({ path: shot });
console.log('screenshot', shot);
await browser.close();
