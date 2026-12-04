import { chromium } from 'playwright';
const browser = await chromium.launch();
const page = await browser.newPage({ viewport: { width: 1400, height: 1000 } });
await page.goto('http://127.0.0.1:3080/', { waitUntil: 'load' });
await page.waitForTimeout(1200);
await page.getByText('Extensão para executar JS/TS no chat DSH', { exact: false }).first().click();
await page.waitForTimeout(2500);
const frames = page.frames().filter((f) => f.url().startsWith('about:srcdoc'));
const last = frames[frames.length - 1];
const info = await last.evaluate(() => ({
  inlineSurface: document.documentElement.style.getPropertyValue('--dsh-surface'),
  inlineBg: document.documentElement.style.getPropertyValue('--dsh-bg'),
  bodyStyle: document.body.getAttribute('style'),
  bodyBg: getComputedStyle(document.body).backgroundColor,
  kind: document.documentElement.dataset.kind,
}));
console.log(JSON.stringify(info, null, 1));
// Send a hello by hand from the page and see whether it applies.
const iframeHandle = await page.evaluateHandle(() => {
  const sections = [...document.querySelectorAll('section')].filter((s) => s.textContent.includes('Requests per hour (working)'));
  return sections[sections.length - 1].querySelector('iframe');
});
const frame = await iframeHandle.contentFrame();
await page.evaluate(() => {
  const sections = [...document.querySelectorAll('section')].filter((s) => s.textContent.includes('Requests per hour (working)'));
  const f = sections[sections.length - 1].querySelector('iframe');
  f.contentWindow.postMessage({ __dshCard: 1, type: 'hello', theme: { surface: '#ff0000', text: '#00ff00' } }, '*');
});
await page.waitForTimeout(300);
const after = await frame.evaluate(() => ({
  inlineSurface: document.documentElement.style.getPropertyValue('--dsh-surface'),
  bodyBg: getComputedStyle(document.body).backgroundColor,
}));
console.log('after manual hello', JSON.stringify(after));
await browser.close();
