import { chromium } from 'playwright';
const browser = await chromium.launch();
const page = await browser.newPage({ viewport: { width: 1400, height: 1000 } });
await page.goto('http://127.0.0.1:3080/', { waitUntil: 'load' });
await page.waitForTimeout(2000);
const items = await page.evaluate(() => {
  const out = [];
  for (const el of document.querySelectorAll('[role="button"],[role="link"],button,a,li')) {
    const text = (el.innerText || '').trim().replace(/\s+/g, ' ').slice(0, 60);
    if (text && el.getBoundingClientRect().x < 320 && el.getBoundingClientRect().width > 80) out.push(text);
  }
  return [...new Set(out)].slice(0, 25);
});
console.log(JSON.stringify(items, null, 1));
await browser.close();
