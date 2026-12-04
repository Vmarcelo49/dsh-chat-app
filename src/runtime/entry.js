/**
 * In-frame runtime for one chat app. Bundled into a single minified IIFE and
 * inlined into the sandboxed document by the card.
 *
 * The frame has an opaque origin: it cannot reach the application, its storage,
 * or its session. Everything it tells the card travels through postMessage, and
 * the card decides whether a report becomes a chat message.
 * @module dsh-chat-app/runtime
 */
import { Fragment, createContext, h, render } from 'preact';
import * as hooks from 'preact/hooks';
import * as compat from 'preact/compat';

const CHANNEL = '__dshChatApp';
const HOOK_NAMES = [
  'useState',
  'useEffect',
  'useLayoutEffect',
  'useRef',
  'useMemo',
  'useCallback',
  'useReducer',
  'useContext',
  'useImperativeHandle',
  'useId',
];

const HOOKS = {};
for (const name of HOOK_NAMES) {
  if (typeof hooks[name] === 'function') HOOKS[name] = hooks[name];
}

/** React-shaped surface handed to authored programs. */
const React = Object.assign({}, compat, HOOKS, {
  createElement: h,
  Fragment,
  createContext,
});
React.default = React;
Object.defineProperty(React, '__esModule', { value: true, enumerable: false });

const parentWindow = window.parent;
const MAX_LOGS = 80;
let logCount = 0;
let lastError = '';

/** Post one message to the owning card. */
function send(message) {
  const payload = Object.assign({ [CHANNEL]: 1 }, message);
  try {
    parentWindow.postMessage(payload, '*');
  } catch (error) {
    // A detached or replaced frame has nowhere to send; nothing to recover.
  }
}

/** Render a value into a short console line. */
function format(value) {
  if (typeof value === 'string') return value;
  if (value instanceof Error) return value.message;
  try {
    const json = JSON.stringify(value);
    if (typeof json === 'string') return json;
  } catch (error) {
    // Cycles and platform objects fall through to String().
  }
  return String(value);
}

/* ------------------------------------------------------------------- theme */

/**
 * Apply the card's live theme values. The document carries the theme it was
 * built with; this corrects it when the card learned the real values later
 * (a session renders before the stored theme is applied).
 * @param {Record<string, string>} theme - Resolved tokens from the card.
 */
function applyTheme(theme) {
  const root = document.documentElement;
  for (const key of ['bg', 'surface', 'border', 'text', 'muted', 'accent', 'error', 'canvas']) {
    const value = theme[key];
    if (typeof value === 'string' && value !== '') root.style.setProperty(`--dsh-${key}`, value);
  }
  if (typeof theme.font === 'string' && theme.font !== '') {
    root.style.setProperty('font-family', theme.font);
    if (document.body) document.body.style.setProperty('font-family', theme.font);
  }
  lastHeight = 0;
}

/* ------------------------------------------------------------------ gesture */

let lastGestureAt = Number.NEGATIVE_INFINITY;
for (const type of ['pointerdown', 'click', 'keydown', 'touchstart']) {
  document.addEventListener(type, (event) => {
    if (event.isTrusted) lastGestureAt = performance.now();
  }, { capture: true, passive: true });
}

/** Whether a report arrived from a recent real user interaction. */
function hasUserGesture() {
  return performance.now() - lastGestureAt < 3000;
}

/* ------------------------------------------------------------------- height */

let lastHeight = 0;
let lastWide = null;
let scheduled = 0;

/** Measure the content box and tell the card when it changed. */
function measure() {
  const body = document.body;
  if (!body) return;
  const root = document.documentElement;
  // Measure the body's intrinsic box so the frame can shrink again when an app
  // collapses content; document scroll dimensions may retain viewport height.
  const height = Math.ceil(body.getBoundingClientRect().height);
  const contentWidth = Math.max(body.scrollWidth, root.scrollWidth);
  const viewportWidth = root.clientWidth || window.innerWidth || 0;
  const wide = viewportWidth > 0 && contentWidth > viewportWidth + 24;
  if (height <= 0) return;
  if (Math.abs(height - lastHeight) < 2 && wide === lastWide) return;
  lastHeight = height;
  lastWide = wide;
  send({ type: 'height', height, wide, width: contentWidth });
}

function scheduleMeasure() {
  if (scheduled !== 0) return;
  scheduled = requestAnimationFrame(() => {
    scheduled = 0;
    measure();
  });
}

function watchSize() {
  if (typeof ResizeObserver !== 'function') return;
  const observer = new ResizeObserver(scheduleMeasure);
  observer.observe(document.documentElement);
  if (document.body) observer.observe(document.body);
}

/* ------------------------------------------------------------------ reports */

/** Turn an arbitrary value into something lossless JSON can carry. */
function toJsonValue(value) {
  if (value === undefined) return null;
  try {
    const json = JSON.stringify(value);
    return json === undefined ? String(value) : JSON.parse(json);
  } catch (error) {
    return format(value);
  }
}

/** Send a value back to the owning card. */
function report(value) {
  send({ type: 'report', value: toJsonValue(value), gesture: hasUserGesture() });
}

/* ------------------------------------------------------------------ logging */

for (const level of ['log', 'info', 'warn', 'error']) {
  const original = console[level];
  if (typeof original !== 'function') continue;
  console[level] = (...args) => {
    original.apply(console, args);
    if (logCount >= MAX_LOGS) return;
    logCount += 1;
    send({ type: 'log', level, text: args.map(format).join(' ').slice(0, 2000) });
  };
}

/** Record and forward one program failure. */
function fail(message) {
  lastError = message;
  console.error('[chat-app]', message);
  send({ type: 'error', message });
}

window.addEventListener('error', (event) => {
  const message = format(event.error || event.message);
  // Browsers report observer-delivery timing warnings as window errors, even
  // though they are not exceptions from the authored app. Keep them out of the
  // app error surface while preserving every other runtime error.
  if (/^ResizeObserver loop (?:completed with undelivered notifications|limit exceeded)\.?$/.test(message)) {
    event.preventDefault();
    return;
  }
  fail(message);
});
window.addEventListener('unhandledrejection', (event) => {
  fail(`Unhandled rejection: ${format(event.reason)}`);
});
window.addEventListener('message', (event) => {
  const data = event.data;
  if (data === null || typeof data !== 'object' || data.__dshCard !== 1) return;
  if (data.type === 'hello') {
    if (data.theme !== undefined && data.theme !== null) applyTheme(data.theme);
    measure();
    send({ type: 'status', error: lastError, mounted: mountedRuntime });
  }
});
document.addEventListener('click', (event) => {
  const target = event.target;
  const anchor = target && typeof target.closest === 'function' ? target.closest('a[href]') : null;
  if (anchor === null) return;
  event.preventDefault();
  send({ type: 'link', href: anchor.getAttribute('href') || '' });
}, true);

/* --------------------------------------------------------------------- boot */

/** Evaluate compiled program source into its default export. */
function evaluate(code) {
  const module = { exports: {} };
  const requireModule = (id) => {
    if (id === 'react' || id === 'preact' || id === 'preact/compat') return React;
    if (id === 'react/jsx-runtime' || id === 'preact/jsx-runtime') {
      return { jsx: h, jsxs: h, jsxDEV: h, Fragment };
    }
    if (id === 'preact/hooks') return HOOKS;
    if (id === 'react-dom') return { createPortal: compat.createPortal, render };
    throw new Error(`Cannot import "${id}" inside a chat app. Available: react, react/jsx-runtime, preact, preact/hooks, react-dom.`);
  };
  const parameterNames = [
    'exports', 'module', 'require', '__jsx', 'Fragment', 'React',
    ...HOOK_NAMES, 'createContext',
  ];
  const parameterValues = [
    module.exports, module, requireModule, h, Fragment, React,
    ...HOOK_NAMES.map((name) => HOOKS[name]), createContext,
  ];
  const factory = new Function(...parameterNames, `${code}\n//# sourceURL=dsh-chat-app.js`);
  factory(...parameterValues);
  const exported = module.exports === null || module.exports === undefined ? undefined : module.exports;
  const candidate = exported && typeof exported === 'object' && 'default' in exported ? exported.default : exported;
  return candidate;
}

let started = false;
let mountedRuntime = false;

/**
 * Mount the program carried by the card's bootstrap payload.
 * @param {{ language?: string, code?: string, data?: unknown, theme?: object }} payload - Bootstrap data embedded by the card.
 */
function start(payload) {
  if (started) return;
  started = true;
  const data = payload.data === undefined ? null : payload.data;
  const theme = payload.theme || {};
  const api = {
    data,
    theme,
    report,
    log: (...args) => send({ type: 'log', level: 'log', text: args.map(format).join(' ') }),
  };
  window.dsh = api;

  document.documentElement.dataset.kind = payload.language === 'html' ? 'html' : 'app';
  watchSize();
  applyTheme(theme);
  window.addEventListener('load', scheduleMeasure);

  if (payload.language !== 'html') {
    try {
      const App = evaluate(typeof payload.code === 'string' ? payload.code : '');
      if (typeof App !== 'function') {
        throw new Error('A chat app must export a default component function, for example: export default function App({ data }) { ... }');
      }
      const root = document.getElementById('dsh-root');
      if (root === null) throw new Error('Missing #dsh-root mount point.');
      render(h(App, { data, theme, report, api }), root);
      mountedRuntime = root.childElementCount > 0;
      if (!mountedRuntime) fail('The component rendered nothing. Return an element from the default export.');
    } catch (error) {
      fail(format(error));
    }
  }

  send({ type: 'ready' });
  scheduleMeasure();
}

window.__DSH_CHAT_APP__ = { start, report };
