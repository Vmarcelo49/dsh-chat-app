/**
 * Headless card test: load the generated client.js, capture the module-loader
 * registration, run the keyed tool view through React's server renderer, and
 * assert the sandboxed frame document carries the program.
 */
import { readFile } from 'node:fs/promises';
import { JSDOM } from 'jsdom';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { compileChatApp } from '../host/compile.js';

const dom = new JSDOM('<!doctype html><html><body><div id="app"></div></body></html>', { url: 'http://127.0.0.1:3080/' });
globalThis.window = dom.window;
globalThis.document = dom.window.document;
try { Object.defineProperty(globalThis, 'navigator', { value: dom.window.navigator, configurable: true }); } catch (error) { /* Node exposes a read-only navigator. */ }
globalThis.getComputedStyle = dom.window.getComputedStyle.bind(dom.window);
// The app sets theme tokens on the root element; mirror that so readTheme() sees values.
dom.window.document.documentElement.style.setProperty('--dsw-alias-bg-base', '#151517');
dom.window.document.documentElement.style.setProperty('--dsw-alias-label-primary', '#f5f5f5');
dom.window.document.documentElement.style.setProperty('--dsw-alias-brand-primary', '#4d6bfe');

const clientSource = await readFile(new URL('../client.js', import.meta.url), 'utf8');

let registration = null;
globalThis.window.__ModuleLoader__ = {
  load(entry) {
    registration = entry;
  },
};

new Function('window', 'document', 'navigator', 'getComputedStyle', clientSource)(
  globalThis.window,
  globalThis.document,
  globalThis.navigator,
  globalThis.getComputedStyle,
);

if (registration === null) throw new Error('client.js did not register a module');
if (registration.id !== '@local/dsh-chat-app') throw new Error(`unexpected id ${registration.id}`);

const built = registration.factory((specifier) => {
  if (specifier === 'react') return React;
  throw new Error(`unexpected import ${specifier}`);
});

if (!Array.isArray(built.inject) || !built.inject.includes('slots')) throw new Error('missing slots injection');

const registrations = [];
const ctx = {
  slots: {
    inject(key, callback) {
      if (key !== 'tool.call.toolview') throw new Error(`unexpected slot ${key}`);
      callback();
    },
    register(options, component) {
      registrations.push({ options, component });
      return () => {};
    },
  },
};
built.apply(ctx);

if (registrations.length !== 1) throw new Error('expected one registration');
if (registrations[0].options.key !== 'chat_app') throw new Error('registered under the wrong tool name');

const source = `import { useState } from 'react';
export default function App({ data, report }) {
  const [n, setN] = useState(0);
  return <div><h2>{data.title}</h2><button onClick={() => { setN(n + 1); report({ label: data.title, clicks: n + 1 }); }}>clicks {n}</button></div>;
}`;
const compiled = compileChatApp({ kind: 'tsx', source });

const meta = {
  v: 1,
  title: 'Click counter',
  kind: 'tsx',
  language: compiled.language,
  source,
  code: compiled.code,
  data: { title: 'Clicks' },
  height: 260,
  report: 'auto',
};

const Card = registrations[0].component;
const html = renderToStaticMarkup(React.createElement(Card, {
  callId: 'call_1',
  toolName: 'chat_app',
  phase: 'result',
  block: { meta, isError: false, content: [], subCalls: [] },
  cwd: '/tmp',
  home: '/home/marcelo',
  inputActions: undefined,
  useInput: undefined,
  openFile: () => {},
  loadImage: undefined,
  inspect: undefined,
  useDisclosure: () => [false, () => {}],
}));

const expected = [
  'Click counter',
  'sandbox="allow-scripts"',
  'dsh-root',
  '__DSH_CHAT_APP__',
  'clicks',
];
for (const fragment of expected) {
  if (!html.includes(fragment)) throw new Error(`markup is missing ${fragment}\n${html.slice(0, 600)}`);
}
if (html.includes('allow-same-origin')) throw new Error('frame must not be granted same-origin');
if (html.includes('could not be compiled')) throw new Error('card rendered a failure state');

console.log('card ok:', html.length, 'bytes of markup');

// Round-trip the frame document: parse the rendered markup, take the srcDoc,
// and boot it with scripts enabled to prove the program actually mounts.
const markupDom = new JSDOM(`<!doctype html><body>${html}</body>`);
const frame = markupDom.window.document.querySelector('iframe');
if (frame === null) throw new Error('no iframe in markup');
const frameDoc = frame.getAttribute('srcdoc');
if (!frameDoc || frameDoc.length < 1000) throw new Error('empty srcdoc');

const frameDom = new JSDOM(frameDoc, { runScripts: 'dangerously', pretendToBeVisual: true, url: 'about:srcdoc' });
const win = frameDom.window;
const posted = [];
win.postMessage = (message) => posted.push(message);
win.eval(frameDoc.match(/<script>window\.__DSH_CHAT_APP__\.start\(/) ? '' : '');
await new Promise((resolve) => setTimeout(resolve, 120));
const mount = win.document.getElementById('dsh-root');
if (!mount || !mount.innerHTML.includes('Clicks')) {
  throw new Error(`frame did not mount: ${mount ? mount.innerHTML.slice(0, 200) : 'no root'}`);
}
await import('node:fs/promises').then((fs) => fs.writeFile('/tmp/frame.html', frameDoc));
console.log('frame ok:', mount.innerHTML.replace(/\s+/g, ' ').slice(0, 100));
