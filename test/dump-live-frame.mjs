import { chromium } from 'playwright';
import { writeFile } from 'node:fs/promises';
const browser = await chromium.launch();
const page = await browser.newPage({ viewport: { width: 1400, height: 900 } });
await page.goto('http://127.0.0.1:3080/', { waitUntil: 'load' });
await page.waitForTimeout(1200);
await page.getByText('Extensão para executar JS/TS no chat DSH', { exact: false }).first().click();
await page.waitForTimeout(2000);
const srcdoc = await page.evaluate(() => {
  const frame = document.querySelector('iframe[sandbox]');
  return frame ? frame.getAttribute('srcdoc') : null;
});
if (srcdoc === null) throw new Error('no frame');
await writeFile('/tmp/live-frame.html', srcdoc);
console.log('wrote', srcdoc.length, 'chars');
await browser.close();
