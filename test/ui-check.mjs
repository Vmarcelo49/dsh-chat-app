import { chromium } from 'playwright';
const browser = await chromium.launch();
const page = await browser.newPage({ viewport: { width: 1400, height: 1000 } });
await page.goto('http://127.0.0.1:3080/', { waitUntil: 'load' });
await page.waitForTimeout(1500);
await page.getByText('Extensão para executar JS/TS no chat DSH', { exact: false }).first().click();
await page.waitForTimeout(2500);
const card = page.locator('section', { hasText: 'Requests per hour (working)' }).last();
await card.scrollIntoViewIfNeeded();
await page.waitForTimeout(800);

await card.getByRole('button', { name: 'Code' }).click();
await page.waitForTimeout(300);
const codeShown = await card.evaluate((el) => el.innerText.includes('__jsx') || el.innerText.includes('return ('));
console.log('code disclosure', codeShown, (await card.evaluate((el) => el.innerText.length)) + ' chars');
await card.getByRole('button', { name: 'Hide code' }).click();
await page.waitForTimeout(200);

// Hover a bar: the tooltip text appears, no message is sent.
const handle = await card.locator('iframe').elementHandle();
const frame = await handle.contentFrame();
await frame.locator('svg rect').nth(2).hover().catch(() => {});
await page.waitForTimeout(300);
const before = await page.evaluate(() => document.body.innerText.includes('reported this value'));
console.log('hover ok, message sent?', before);
await card.screenshot({ path: '/tmp/card-ui.png' });
await browser.close();
