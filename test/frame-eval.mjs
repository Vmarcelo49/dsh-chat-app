import { chromium } from 'playwright';
const browser = await chromium.launch();
const page = await browser.newPage({ viewport: { width: 1400, height: 900 } });
await page.goto('http://127.0.0.1:3080/', { waitUntil: 'load' });
await page.waitForTimeout(1200);
await page.getByText('Extensão para executar JS/TS no chat DSH', { exact: false }).first().click();
await page.waitForTimeout(2000);

const frames = page.frames().filter((f) => f.url().startsWith('about:srcdoc'));
for (const frame of frames) {
  const report = await frame.evaluate(() => {
    const scripts = [...document.querySelectorAll('script')];
    const bootstrap = scripts[scripts.length - 1].textContent;
    const start = bootstrap.indexOf('start(') + 6;
    const json = bootstrap.slice(start, bootstrap.lastIndexOf(')'));
    let payload = null;
    let parseError = null;
    try { payload = JSON.parse(json); } catch (error) { parseError = error.message; }
    if (payload === null) return { parseError, jsonHead: json.slice(0, 120) };

    const module = { exports: {} };
    const out = { codeLen: payload.code.length, lang: payload.language, codeHead: payload.code.slice(0, 160) };
    try {
      const factory = new Function('exports', 'module', 'require', 'h', 'Fragment', 'React',
        'useState', 'useEffect', 'useLayoutEffect', 'useRef', 'useMemo', 'useCallback', 'useReducer',
        'useContext', 'useImperativeHandle', 'useId', 'createContext', payload.code);
      out.parsed = true;
    } catch (error) {
      out.parseError = String(error);
      return out;
    }
    try {
      // Re-run the frame's own start with a clean root to see what happens.
      const root = document.getElementById('dsh-root');
      out.rootChildrenBefore = root.childElementCount;
      const global = window.__DSH_CHAT_APP__;
      out.globalKeys = Object.keys(global);
      out.hooks = typeof window.dsh;
    } catch (error) {
      out.runtimeError = String(error);
    }
    return out;
  }).catch((error) => ({ evalFailed: error.message }));
  console.log(JSON.stringify(report, null, 1));
}
await browser.close();
