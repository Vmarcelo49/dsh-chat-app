import { chromium } from 'playwright';
const browser = await chromium.launch();
const page = await browser.newPage({ viewport: { width: 1400, height: 900 } });
await page.goto('http://127.0.0.1:3080/', { waitUntil: 'load' });
await page.waitForTimeout(1500);
await page.getByText('Extensão para executar JS/TS no chat DSH', { exact: false }).first().click();
await page.waitForTimeout(2500);
const srcdocFrames = () => page.frames().filter((f) => f.url().startsWith('about:srcdoc'));
console.log('at bottom: frames', srcdocFrames().length);

// Scroll the transcript to the very top and back a few times.
for (let i = 0; i < 6; i += 1) {
  await page.mouse.move(700, 400);
  await page.mouse.wheel(0, -4000);
  await page.waitForTimeout(250);
}
await page.waitForTimeout(800);
console.log('after scrolling up: frames', srcdocFrames().length, 'iframes', await page.evaluate(() => document.querySelectorAll('iframe[sandbox]').length));
for (let i = 0; i < 6; i += 1) {
  await page.mouse.move(700, 400);
  await page.mouse.wheel(0, 4000);
  await page.waitForTimeout(250);
}
await page.waitForTimeout(800);
console.log('back at bottom: frames', srcdocFrames().length);
await browser.close();
