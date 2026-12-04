import { chromium } from 'playwright';
const browser = await chromium.launch();
const page = await browser.newPage({ viewport: { width: 1400, height: 1000 } });
const logs = [];
page.on('console', (m) => { if (/chat-app/.test(m.text())) logs.push(`[${m.type()}] ${m.text().slice(0, 200)}`); });
await page.goto('http://127.0.0.1:3080/', { waitUntil: 'load' });
await page.waitForTimeout(1500);
await page.getByText('Extensão para executar JS/TS no chat DSH', { exact: false }).first().click();
await page.waitForTimeout(2500);

const title = 'Requests per hour (working)';
const card = page.locator('section', { hasText: title }).last();
await card.scrollIntoViewIfNeeded();
await page.waitForTimeout(1000);

const info = await page.evaluate((t) => {
  const sections = [...document.querySelectorAll('section')].filter((s) => s.textContent.includes(t));
  const section = sections[sections.length - 1];
  const frame = section.querySelector('iframe');
  return {
    text: section.innerText.replace(/\s+/g, ' ').slice(0, 120),
    height: Math.round(frame.getBoundingClientRect().height),
    sectionBg: getComputedStyle(section).backgroundColor,
  };
}, title);
console.log('card', JSON.stringify(info));

const frames = page.frames().filter((f) => f.url().startsWith('about:srcdoc'));
const frame = frames[frames.length - 1];
const state = await frame.evaluate(() => ({
  bars: document.querySelectorAll('svg rect').length,
  bodyBg: getComputedStyle(document.body).backgroundColor,
  inlineSurface: document.documentElement.style.getPropertyValue('--dsh-surface'),
  textColor: getComputedStyle(document.body).color,
  bodyHeight: Math.round(document.body.getBoundingClientRect().height),
}));
console.log('frame', JSON.stringify(state));
console.log('logs', JSON.stringify(logs.slice(0, 4)));
await card.screenshot({ path: '/tmp/card-final.png' });
console.log('screenshot /tmp/card-final.png');
await browser.close();
