import { chromium } from 'playwright';
const browser = await chromium.launch();
const page = await browser.newPage({ viewport: { width: 1400, height: 900 } });
await page.goto('http://127.0.0.1:3080/', { waitUntil: 'load' });
await page.waitForTimeout(1200);
await page.getByText('Extensão para executar JS/TS no chat DSH', { exact: false }).first().click();
await page.waitForTimeout(2000);
const info = await page.evaluate(() => {
  const read = (el) => el === null ? null : ({
    tag: el.tagName.toLowerCase(),
    bg: getComputedStyle(el).getPropertyValue('--dsw-alias-bg-base').trim(),
    surface: getComputedStyle(el).getPropertyValue('--dsw-alias-bg-layer-1').trim(),
    text: getComputedStyle(el).getPropertyValue('--dsw-alias-label-primary').trim(),
    scheme: getComputedStyle(el).colorScheme,
  });
  const card = [...document.querySelectorAll('section')].find((s) => s.textContent.includes('Requests per hour')) || null;
  const carriers = [...document.querySelectorAll('*')].filter((el) => el !== document.documentElement && getComputedStyle(el).getPropertyValue('--dsw-alias-bg-base').trim() !== '').slice(0, 3).map(read);
  return {
    html: read(document.documentElement),
    body: read(document.body),
    card: read(card),
    carriers,
    themeAttrs: [...document.querySelectorAll('[data-theme],[class*=theme]')].slice(0, 5).map((el) => el.tagName + ':' + el.className),
  };
});
console.log(JSON.stringify(info, null, 1));
await browser.close();
