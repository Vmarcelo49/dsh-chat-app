import { chromium } from 'playwright';
const browser = await chromium.launch();
const page = await browser.newPage({ viewport: { width: 1400, height: 1000 } });
const logs = [];
page.on('console', (m) => { if (/chat-app/.test(m.text())) logs.push(`[${m.type()}] ${m.text().slice(0, 300)}`); });
page.on('pageerror', (e) => logs.push(`[pageerror] ${e.message.slice(0, 300)}`));
await page.goto('http://127.0.0.1:3080/', { waitUntil: 'load' });
await page.waitForTimeout(1500);
await page.getByText('Extensão para executar JS/TS no chat DSH', { exact: false }).first().click();
await page.waitForTimeout(2000);

// Jump to the newest card.
const title = 'Requests per hour (working)';
const card = page.locator('section', { hasText: title }).last();
await card.scrollIntoViewIfNeeded();
await page.waitForTimeout(1200);

const info = await page.evaluate((t) => {
  const sections = [...document.querySelectorAll('section')].filter((s) => s.textContent.includes(t));
  const section = sections[sections.length - 1];
  if (!section) return null;
  const frame = section.querySelector('iframe');
  return {
    cardText: section.innerText.slice(0, 200),
    hasFrame: frame !== null,
    frameHeight: frame ? frame.getBoundingClientRect().height : 0,
    frameWidth: frame ? frame.getBoundingClientRect().width : 0,
  };
}, title);
console.log('card', JSON.stringify(info));

const frames = page.frames().filter((f) => f.url().startsWith('about:srcdoc'));
const last = frames[frames.length - 1];
if (last) {
  const state = await last.evaluate(() => {
    const root = document.getElementById('dsh-root');
    return {
      html: root ? root.innerHTML.length : 0,
      svgBars: document.querySelectorAll('svg rect').length,
      text: document.body.innerText.replace(/\s+/g, ' ').slice(0, 160),
      bodyBg: getComputedStyle(document.body).backgroundColor,
      bodyHeight: document.body.getBoundingClientRect().height,
    };
  });
  console.log('frame', JSON.stringify(state));
}
console.log('logs', JSON.stringify(logs.slice(0, 5)));
if (info && info.hasFrame !== false) {
  await card.screenshot({ path: '/tmp/card-live.png' });
  console.log('screenshot /tmp/card-live.png');
}
await browser.close();
