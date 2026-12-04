/**
 * Browser probe: load a page in Chromium, report console/page errors and the
 * rendered text of every frame, and write a screenshot.
 * Usage: node test/probe.mjs <url> <out.png>
 */
import { chromium } from 'playwright';

const url = process.argv[2] ?? 'file:///tmp/harness.html';
const out = process.argv[3] ?? '/tmp/probe.png';

const browser = await chromium.launch();
const page = await browser.newPage({ viewport: { width: 900, height: 700 } });
const logs = [];
page.on('console', (message) => logs.push(`[${message.type()}] ${message.text()}`));
page.on('pageerror', (error) => logs.push(`[pageerror] ${error.message}`));
page.on('requestfailed', (request) => logs.push(`[requestfailed] ${request.url()} ${request.failure()?.errorText ?? ''}`));

await page.goto(url, { waitUntil: 'load' });
await page.waitForTimeout(1200);

console.log('-- logging --');
for (const line of logs.slice(0, 40)) console.log(line);

console.log('-- frames --');
for (const frame of page.frames()) {
  let text = '';
  let markup = '';
  try {
    text = (await frame.evaluate(() => document.body && document.body.innerText ? document.body.innerText.slice(0, 200) : '')).trim();
    markup = (await frame.evaluate(() => document.body ? document.body.innerHTML.slice(0, 160) : '')).trim();
  } catch (error) {
    text = `unreadable: ${error.message}`;
  }
  console.log(JSON.stringify({ url: frame.url(), text, markup }));
}

await page.screenshot({ path: out, fullPage: false });
console.log('screenshot', out);
await browser.close();
