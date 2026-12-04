import { readFile } from 'node:fs/promises';
import { JSDOM } from 'jsdom';

const runtime = await readFile('/workspace/build/runtime.js', 'utf8').catch(() => readFile('/home/marcelo/Projects/dsh-plugins/dsh-chat-app/build/runtime.js', 'utf8'));
const code = await readFile('/tmp/live-code-1.js', 'utf8');

const dom = new JSDOM('<!doctype html><html><body><div id="dsh-root"></div><div id="plain"></div></body></html>', {
  runScripts: 'dangerously', pretendToBeVisual: true, url: 'http://127.0.0.1:3080/',
});
const { window } = dom;
const messages = [];
window.postMessage = (m) => messages.push(m);
window.addEventListener('error', (e) => messages.push({ type: 'window-error', message: String(e.message) }));

const script = window.document.createElement('script');
script.textContent = runtime;
window.document.body.appendChild(script);

window.document.body.getBoundingClientRect = () => ({ x:0,y:0,top:0,left:0,right:400,bottom:180,width:400,height:180,toJSON(){} });

window.__DSH_CHAT_APP__.start({
  language: 'js',
  code,
  data: { title: 'Requests per hour (today)', unit: 'requests', points: [{ hour: '08h', value: 42 }, { hour: '09h', value: 88 }] },
  theme: { text: '#e9edf5', accent: '#4a6cf0', border: '#2a3547', muted: '#9aa7bd', surface: '#18202d' },
});
await new Promise((r) => setTimeout(r, 80));
const root = window.document.getElementById('dsh-root');
console.log('root', root.innerHTML.replace(/\s+/g, ' ').slice(0, 200));
console.log('messages', JSON.stringify(messages.filter((m) => m.type !== 'height').slice(0, 5)));
