import { chromium } from 'playwright';
const browser = await chromium.launch();
const page = await browser.newPage({ viewport: { width: 1400, height: 1000 } });
await page.goto('http://127.0.0.1:3080/', { waitUntil: 'load' });
await page.waitForTimeout(1500);

const mine = 'Extensão para executar JS/TS no chat DSH';
const srcdocFrames = () => page.frames().filter((f) => f.url().startsWith('about:srcdoc'));

await page.getByText(mine, { exact: false }).first().click();
await page.waitForTimeout(2500);
const first = srcdocFrames();
console.log('chat A: frames', first.length, 'iframes in DOM', await page.evaluate(() => document.querySelectorAll('iframe[sandbox]').length));

await page.getByText('New Session', { exact: true }).first().click();
await page.waitForTimeout(1500);
console.log('new session: frames', srcdocFrames().length, 'iframes in DOM', await page.evaluate(() => document.querySelectorAll('iframe[sandbox]').length));
console.log('old frames detached?', first.map((f) => f.isDetached()));

await page.getByText(mine, { exact: false }).first().click();
await page.waitForTimeout(2500);
const second = srcdocFrames();
console.log('back to A: frames', second.length, 'iframes in DOM', await page.evaluate(() => document.querySelectorAll('iframe[sandbox]').length));
console.log('same frame objects?', second.map((f, i) => f === first[i]));

for (const [i, f] of second.entries()) {
  const info = await f.evaluate(() => ({ bars: document.querySelectorAll('svg rect').length, kind: document.documentElement.dataset.kind })).catch((e) => ({ error: e.message }));
  console.log('frame', i, JSON.stringify(info));
}
await browser.close();
