import { chromium } from 'playwright';
import { writeFile } from 'node:fs/promises';
const browser = await chromium.launch();
const page = await browser.newPage({ viewport: { width: 1400, height: 1000 } });
await page.goto('http://127.0.0.1:3080/', { waitUntil: 'load' });
await page.waitForTimeout(1200);
await page.getByText('Extensão para executar JS/TS no chat DSH', { exact: false }).first().click();
await page.waitForTimeout(2500);
const frames = page.frames().filter((f) => f.url().startsWith('about:srcdoc'));
for (const [index, frame] of frames.entries()) {
  const payload = await frame.evaluate(() => {
    const scripts = [...document.querySelectorAll('script')];
    const last = scripts[scripts.length - 1];
    if (!last) return null;
    const text = last.textContent;
    const start = text.indexOf('start(') + 6;
    try { return JSON.parse(text.slice(start, text.lastIndexOf(')'))); } catch (error) { return { error: error.message }; }
  });
  if (payload && payload.language) {
    await writeFile(`/tmp/live-code-${index}.js`, payload.code);
    console.log(index, payload.language, payload.code.length, JSON.stringify(payload.data).slice(0, 80));
  }
}
await browser.close();
