import { chromium } from 'playwright';
const browser = await chromium.launch();
const page = await browser.newPage({ viewport: { width: 1400, height: 900 } });
const logs = [];
page.on('console', (m) => logs.push(`[${m.type()}] ${m.text().slice(0, 300)}`));
page.on('pageerror', (e) => logs.push(`[pageerror] ${e.message.slice(0, 300)}`));
await page.goto('http://127.0.0.1:3080/', { waitUntil: 'load' });
await page.waitForTimeout(1200);
await page.getByText('Extensão para executar JS/TS no chat DSH', { exact: false }).first().click();
await page.waitForTimeout(2500);

const frames = page.frames().filter((f) => f.url().startsWith('about:srcdoc'));
for (const frame of frames) {
  const state = await frame.evaluate(() => {
    const root = document.getElementById('dsh-root');
    return {
      hasDsh: typeof window.dsh,
      hasGlobal: Object.keys(window.__DSH_CHAT_APP__ || {}),
      rootExists: root !== null,
      rootHtml: root ? root.innerHTML.slice(0, 200) : null,
      bodyLen: document.body.innerHTML.length,
      bodyStart: document.body.innerHTML.slice(-400),
    };
  }).catch((e) => ({ error: e.message }));
  console.log('state', JSON.stringify(state, null, 1));
}

// Also read what the card itself shows.
const card = await page.evaluate(() => {
  const section = [...document.querySelectorAll('section')].find((s) => s.textContent.includes('Requests per hour'));
  return section ? section.innerText.slice(0, 300) : null;
});
console.log('card text', JSON.stringify(card));
console.log('-- frame console --');
for (const l of logs.filter((l) => !l.includes('deepseek-account') && !l.includes('404'))) console.log(l);
await browser.close();
