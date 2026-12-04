import { chromium } from 'playwright';
const browser = await chromium.launch();
const page = await browser.newPage({ viewport: { width: 1400, height: 900 } });
const logs = [];
page.on('console', (m) => logs.push(`[${m.type()}] ${m.text().slice(0, 300)}`));
page.on('pageerror', (e) => logs.push(`[pageerror] ${e.message.slice(0, 300)}`));
await page.goto('http://127.0.0.1:3080/', { waitUntil: 'load' });
await page.waitForTimeout(1500);
await page.getByText('Extensão para executar JS/TS no chat DSH', { exact: false }).first().click();
await page.waitForTimeout(2500);

const info = await page.evaluate(() => {
  const frame = document.querySelector('iframe[sandbox]');
  return frame === null ? null : {
    sandbox: frame.getAttribute('sandbox'),
    srcdocLength: (frame.getAttribute('srcdoc') || '').length,
    hasStart: (frame.getAttribute('srcdoc') || '').includes('__DSH_CHAT_APP__'),
    styleHeight: frame.style.height,
    cls: frame.className,
  };
});
console.log('iframe attrs', JSON.stringify(info));

const frames = page.frames().filter((f) => f.url().startsWith('about:srcdoc') || f.url().startsWith('blob:'));
for (const frame of frames) {
  const detail = await frame.evaluate(() => ({
    readyState: document.readyState,
    hasGlobal: typeof window.__DSH_CHAT_APP__,
    scripts: [...document.querySelectorAll('script')].map((s) => s.textContent.length),
    rootHtml: (document.getElementById('dsh-root') || {}).innerHTML,
    head: document.head.innerHTML.slice(0, 200),
    bodyBg: getComputedStyle(document.body).backgroundColor,
  })).catch((e) => ({ error: e.message }));
  console.log('frame', JSON.stringify(detail));
}
console.log('-- console (first 20) --');
for (const l of logs.slice(0, 20)) console.log(l);
await browser.close();
