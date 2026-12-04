import { chromium } from 'playwright';
const browser = await chromium.launch();
const page = await browser.newPage({ viewport: { width: 900, height: 600 } });
page.on('console', (m) => console.log(`[${m.type()}] ${m.text().slice(0, 400)}`));
page.on('pageerror', (e) => console.log(`[pageerror] ${e.message.slice(0, 400)}`));
await page.goto('file:///tmp/live-frame2.html', { waitUntil: 'load' });
await page.waitForTimeout(600);
const state = await page.evaluate(() => {
  const root = document.getElementById('dsh-root');
  return {
    root: root ? root.innerHTML.slice(0, 200) : null,
    dsh: typeof window.dsh,
    height: document.body.getBoundingClientRect().height,
  };
});
console.log(JSON.stringify(state).slice(0, 600));
await page.screenshot({ path: '/tmp/live-frame2.png' });
await browser.close();
