/**
 * Headless runtime test: run the built in-frame bundle inside jsdom, mount a
 * compiled program, and check the bridge messages and rendered DOM.
 */
import { readFile } from 'node:fs/promises';
import { JSDOM } from 'jsdom';
import { compileChatApp } from '../host/compile.js';

const runtime = await readFile(new URL('../build/runtime.js', import.meta.url), 'utf8');

const dom = new JSDOM('<!doctype html><html><head></head><body><div id="dsh-root"></div></body></html>', {
  runScripts: 'dangerously',
  pretendToBeVisual: true,
  url: 'http://127.0.0.1:3080/',
});
const { window } = dom;
const messages = [];
window.postMessage = (message) => messages.push(message);
let measuredBodyHeight = 123;

const script = window.document.createElement('script');
script.textContent = runtime;
window.document.body.appendChild(script);

if (typeof window.__DSH_CHAT_APP__ !== 'object') throw new Error('runtime did not install its global');

const source = `import { useEffect, useState } from 'react';
export default function App({ data, report }) {
  const [n, setN] = useState(0);
  useEffect(() => { document.body.dataset.mounted = 'yes'; }, []);
  return <div>
    <h2>{data.title}</h2>
    <button id="go" onClick={() => { setN(n + 1); report({ clicks: n + 1 }); }}>clicks {n}</button>
  </div>;
}`;

const compiled = compileChatApp({ kind: 'tsx', source });
// jsdom has no layout engine; give the body a measurable box that can shrink.
window.document.body.getBoundingClientRect = () => ({ x: 0, y: 0, top: 0, left: 0, right: 400, bottom: measuredBodyHeight, width: 400, height: measuredBodyHeight, toJSON() {} });
window.__DSH_CHAT_APP__.start({
  language: compiled.language,
  code: compiled.code,
  data: { title: 'Clicks' },
  theme: { bg: '#151517', text: '#f5f5f5' },
});

await new Promise((resolve) => setTimeout(resolve, 60));

const root = window.document.getElementById('dsh-root');
if (!root || !root.innerHTML.includes('Clicks')) {
  throw new Error(`program did not render: ${root ? root.innerHTML : 'no root'}`);
}
if (!root.innerHTML.includes('clicks 0')) throw new Error('state did not render');
if (window.document.body.dataset.mounted !== 'yes') throw new Error('useEffect did not run');
if (!messages.some((message) => message.type === 'ready')) throw new Error('no ready message');
if (!messages.some((message) => message.type === 'height')) throw new Error('no height message');
if (typeof window.dsh.report !== 'function') throw new Error('window.dsh.report missing');

const errorCountBeforeResizeWarning = messages.filter((message) => message.type === 'error').length;
const resizeWarning = new window.ErrorEvent('error', {
  message: 'ResizeObserver loop completed with undelivered notifications.',
  cancelable: true,
});
const resizeWarningDispatchResult = window.dispatchEvent(resizeWarning);
if (resizeWarningDispatchResult !== false || !resizeWarning.defaultPrevented) {
  throw new Error('ResizeObserver delivery warning was not suppressed');
}
if (messages.filter((message) => message.type === 'error').length !== errorCountBeforeResizeWarning) {
  throw new Error('ResizeObserver delivery warning became an app error');
}

measuredBodyHeight = 40;
window.dispatchEvent(new window.MessageEvent('message', { data: { __dshCard: 1, type: 'hello' } }));
const shrinkReport = messages.filter((message) => message.type === 'height').at(-1);
if (shrinkReport.height !== 40) throw new Error(`frame did not report collapsed height: ${shrinkReport.height}`);

const button = window.document.getElementById('go');
button.dispatchEvent(new window.MouseEvent('click', { bubbles: true, isTrusted: false }));
// jsdom cannot mint trusted events; the card is what rejects untrusted reports.
const report = messages.find((message) => message.type === 'report');
if (report === undefined) throw new Error('report did not reach the bridge');
if (report.gesture !== false) throw new Error('an untrusted click must not count as a gesture');
if (report.value.clicks !== 1) throw new Error(`unexpected report value ${JSON.stringify(report.value)}`);

console.log('runtime ok:', root.innerHTML.replace(/\s+/g, ' ').slice(0, 120));
