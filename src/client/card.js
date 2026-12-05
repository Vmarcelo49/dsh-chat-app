/**
 * Client half of the chat app bundle: the keyed Tool view and durable Chat node.
 *
 * One card per call. The card owns a sandboxed frame (opaque origin, scripts
 * only), keeps its height in sync, surfaces frame errors, and turns a reported
 * value into a chat message or a composer draft.
 *
 * Build input: `React` (module table) and `RUNTIME` (the minified in-frame
 * runtime) are provided by the generated wrapper in client.js.
 */

const APPLY_KEY = 'chat_app';
const CHAT_NODE_KEY = 'chat-app';
const FALLBACK_HEIGHT = 340;
const MIN_HEIGHT = 120;
const MAX_HEIGHT = 900;
const MAX_REPORTS = 6;

const COLOR_TOKENS = {
  bg: '--dsw-alias-bg-base',
  surface: '--dsw-alias-bg-layer-1',
  border: '--dsw-alias-border-l1',
  text: '--dsw-alias-label-primary',
  muted: '--dsw-alias-label-secondary',
  accent: '--dsw-alias-brand-primary',
  error: '--dsw-alias-state-error-primary',
};

const noopHook = () => null;

/** Clamp one reported or requested height into the card range. */
function clampHeight(value, fallback) {
  const height = typeof value === 'number' && Number.isFinite(value) ? Math.round(value) : fallback;
  return Math.min(MAX_HEIGHT, Math.max(MIN_HEIGHT, height));
}

/**
 * Read the live theme values the frame needs to look native.
 * The card's own element is the right source: the stored theme is applied below
 * the document element, so reading `:root` can return the default palette.
 * @param {Element | null} host - The card's container, when mounted.
 */
function readTheme(host) {
  const theme = {};
  try {
    const element = host || document.body || document.documentElement;
    const styles = getComputedStyle(element);
    for (let ancestor = element; ancestor; ancestor = ancestor.parentElement) {
      const color = getComputedStyle(ancestor).backgroundColor;
      if (color && color !== 'transparent' && color !== 'rgba(0, 0, 0, 0)') {
        theme.canvas = color;
        break;
      }
    }
    for (const key of Object.keys(COLOR_TOKENS)) {
      const value = styles.getPropertyValue(COLOR_TOKENS[key]).trim();
      if (value !== '') theme[key] = value;
    }
    const body = getComputedStyle(document.body);
    theme.font = body.fontFamily || 'system-ui, -apple-system, sans-serif';
  } catch (error) {
    theme.font = 'system-ui, -apple-system, sans-serif';
  }
  if (typeof theme.font !== 'string' || theme.font === '') theme.font = 'system-ui, -apple-system, sans-serif';
  return theme;
}

/** Base document styles every frame starts from. */
function baseCss(theme, language) {
  const declarations = [];
  for (const key of Object.keys(COLOR_TOKENS)) {
    if (typeof theme[key] === 'string') declarations.push(`--dsh-${key}:${theme[key]};`);
  }
  const font = `font-family:${theme.font || 'system-ui, sans-serif'};`;
  const paint = 'background:transparent;';
  return [
    `:root{${declarations.join('')}${font}color:var(--dsh-text,#111);--dsh-canvas:${theme.canvas || 'transparent'};}`,
    `html,body{margin:0;padding:0;${paint}${font}color:var(--dsh-text,#111);-webkit-font-smoothing:antialiased;}`,
    'html{background-color:var(--dsh-canvas);}',
    '*,*::before,*::after{box-sizing:border-box;}',
    '#dsh-root{min-height:1px;}',
    ':where(button,input,select,textarea){font:inherit;color:var(--dsh-text,#111);}',
    ':where(button){appearance:none;border:1px solid var(--dsh-border,#ccc);border-radius:7px;padding:6px 10px;background:var(--dsh-surface,transparent);cursor:pointer;}',
    ':where(input:not([type=checkbox]):not([type=radio]):not([type=range]),select,textarea){max-width:100%;border:1px solid var(--dsh-border,#ccc);border-radius:6px;padding:6px 9px;background:var(--dsh-surface,transparent);}',
    ':where(button:hover:not(:disabled)){border-color:var(--dsh-accent,#247bbf);}',
    ':where(input[type=checkbox],input[type=radio],input[type=range]){accent-color:var(--dsh-accent,#247bbf);}',
    ':where(button:disabled,input:disabled,select:disabled,textarea:disabled){cursor:not-allowed;opacity:.6;}',
    ':where(button,input,select,textarea,[tabindex]):focus-visible{outline:2px solid var(--dsh-accent,#247bbf);outline-offset:2px;}',
    ':where(img,svg,canvas,video){max-width:100%;}',
    ':where(pre){max-width:100%;overflow:auto;}',
    'a{color:var(--dsh-accent,#247bbf);}',
  ].join('');
}

/** Prevent an authored `</script>` from closing the bootstrap script early. */
function escapeScriptText(value) {
  return String(value).replace(/<\/(script)/gi, '<\\/$1');
}

/** Insert the frame styles and bootstrap scripts into an authored document. */
function injectIntoDocument(document, css, bootstrap) {
  let out = document;
  const style = `<style>${css}</style>`;
  if (/<\/head>/i.test(out)) out = out.replace(/<\/head>/i, `${style}</head>`);
  else if (/<body[^>]*>/i.test(out)) out = out.replace(/(<body[^>]*>)/i, `$1${style}`);
  else out = `${style}${out}`;
  if (/<\/body>/i.test(out)) out = out.replace(/<\/body>/i, `${bootstrap}</body>`);
  else out = `${out}${bootstrap}`;
  return out;
}

/** Build the complete sandboxed document for one payload. */
function buildDocument(meta, theme) {
  const bootstrap = [
    '<script>', escapeScriptText(RUNTIME), '</script>',
    '<script>window.__DSH_CHAT_APP__.start(', escapeScriptText(JSON.stringify({
      language: meta.language,
      code: meta.code,
      data: meta.data === undefined ? null : meta.data,
      theme,
    })), ')</script>',
  ].join('');
  const css = baseCss(theme, meta.language);
  if (meta.language === 'html' && /<!doctype|<html[\s>]/i.test(meta.source)) {
    return injectIntoDocument(meta.source, css, bootstrap);
  }
  const body = meta.language === 'html' ? `<div id="dsh-root">${meta.source}</div>` : '<div id="dsh-root"></div>';
  return `<!doctype html><html><head><meta charset="utf-8"><meta name="color-scheme" content="light dark"><style>${css}</style></head><body>${body}${bootstrap}</body></html>`;
}

/** The user-visible message a reported value becomes. */
function formatReport(title, value) {
  let json;
  try {
    json = JSON.stringify(value, null, 2);
  } catch (error) {
    json = String(value);
  }
  if (typeof json !== 'string') json = String(value);
  if (json.length > 4000) json = `${json.slice(0, 4000)}\n… truncated`;
  return `Widget "${title}" reported this value from the chat UI:\n\n\`\`\`json\n${json}\n\`\`\``;
}

/** Copy text without a composer to put it in. */
function copyText(text) {
  try {
    void navigator.clipboard.writeText(text);
  } catch (error) {
    // Clipboard access can be denied; the status line still reports the attempt.
  }
}

/** Flatten a result's text content for the failure state. */
function resultText(content) {
  if (!Array.isArray(content)) return '';
  return content
    .filter((block) => block && block.type === 'text' && typeof block.text === 'string')
    .map((block) => block.text)
    .join('\n')
    .trim();
}

/** Whether a durable Tool result carries this plugin's complete render payload. */
function isChatAppMeta(value) {
  return value !== null && typeof value === 'object'
    && value.v === 1
    && typeof value.title === 'string'
    && ['tsx', 'js', 'html'].includes(value.kind)
    && typeof value.language === 'string'
    && typeof value.source === 'string'
    && typeof value.code === 'string'
    && typeof value.height === 'number' && Number.isFinite(value.height)
    && ['auto', 'draft', 'off'].includes(value.report);
}

/** Old persisted surface events predate the marker and are append-only by construction. */
function isAppendOrLegacySurfaceEvent(event) {
  return event.surfaceOp === undefined || event.surfaceOp === 'append';
}

function chatAppCallId(event) {
  if (event.type === 'tool/call') return String(event.data.callId);
  if (event.type === 'tool/result') return String(event.data.message?.source?.callId ?? '');
  if (event.type === 'tool/ptc-dispatch-start' || event.type === 'tool/ptc-dispatch') {
    return String(event.data.subCallId);
  }
  return '';
}

function hasCallId(event) {
  return chatAppCallId(event) !== '';
}

function chatAppMetaFromEvent(event) {
  if (event.type === 'tool/result') {
    if (!isAppendOrLegacySurfaceEvent(event) || event.data.message?.isError === true) return undefined;
    return isChatAppMeta(event.data.meta) && hasCallId(event) ? event.data.meta : undefined;
  }
  if (event.type === 'tool/ptc-dispatch') {
    if (event.data.isError === true) return undefined;
    return isChatAppMeta(event.data.meta) && hasCallId(event) ? event.data.meta : undefined;
  }
  return undefined;
}

/** Durable Conversation definition that replays successful Chat App payloads outside Work details. */
const chatAppDefinition = {
  kind: 'chat-app',
  target: 'chat',
  match: {
    'tool/call': event => event.data.name === APPLY_KEY && hasCallId(event)
      ? { id: String(event.data.callId), role: 'start' } : null,
    'tool/result': event => chatAppMetaFromEvent(event) !== undefined
      ? { id: chatAppCallId(event), role: 'start' } : null,
    'tool/ptc-dispatch-start': event => event.data.name === APPLY_KEY && hasCallId(event)
      ? { id: chatAppCallId(event), role: 'start' } : null,
    'tool/ptc-dispatch': event => event.data.name === APPLY_KEY && hasCallId(event) && chatAppMetaFromEvent(event) !== undefined
      ? { id: chatAppCallId(event), role: 'start' } : null,
  },
  start(_context, match) {
    const event = match.event;
    return {
      name: event.type === 'tool/call' || event.type === 'tool/ptc-dispatch-start' || event.type === 'tool/ptc-dispatch'
        ? event.data.name : undefined,
      seq: event.seq,
      time: event.time,
      meta: chatAppMetaFromEvent(event),
    };
  },
  update(context, match) {
    const event = match.event;
    const meta = chatAppMetaFromEvent(event);
    if (meta === undefined || context.state.name !== undefined && context.state.name !== APPLY_KEY) return context.state;
    return { ...context.state, name: APPLY_KEY, seq: event.seq, time: event.time, meta };
  },
  buildViewNode(context) {
    const start = context.start;
    const state = context.state;
    if (start === undefined || state === undefined || !isChatAppMeta(state.meta)) return null;
    return {
      key: context.key,
      kind: CHAT_NODE_KEY,
      id: context.id,
      target: 'chat',
      anchorSeq: start.event.seq,
      location: start.location,
      groupTree: 'turn',
      visibility: 'visible',
      data: { meta: state.meta, time: state.time },
    };
  },
};

const styles = {
  card: {
    margin: '10px 0',
    padding: '12px clamp(10px, 2%, 16px) 4px',
    minWidth: 0,
    background: 'transparent',
  },
  footer: {
    display: 'flex',
    alignItems: 'center',
    flexWrap: 'wrap',
    gap: 8,
    minHeight: 42,
    padding: '8px 0 0',
  },
  status: {
    color: 'var(--dsw-alias-label-secondary)',
    fontSize: 12,
    lineHeight: 1.4,
    flex: '1 1 auto',
    minWidth: 0,
    overflowWrap: 'anywhere',
  },
  button: {
    appearance: 'none',
    border: '1px solid var(--dsw-alias-border-l1)',
    background: 'var(--dsw-alias-bg-layer-1)',
    color: 'var(--dsw-alias-label-primary)',
    font: 'inherit',
    fontSize: 12,
    fontWeight: 500,
    lineHeight: 1.3,
    minHeight: 30,
    padding: '5px 10px',
    borderRadius: 7,
    cursor: 'pointer',
    flex: '0 0 auto',
  },
  banner: {
    padding: '10px 12px',
    fontSize: 13,
    lineHeight: 1.5,
    color: 'var(--dsw-alias-state-error-primary)',
    background: 'color-mix(in srgb, var(--dsw-alias-state-error-primary) 10%, transparent)',
    borderBottom: '1px solid var(--dsw-alias-border-l1)',
    whiteSpace: 'pre-wrap',
    overflowWrap: 'anywhere',
  },
  frame: {
    display: 'block',
    width: '100%',
    maxHeight: '80vh',
    border: 0,
    background: 'transparent',
  },
  frameViewport: {
    width: '100%',
    overflowX: 'auto',
    overflowY: 'hidden',
    overscrollBehaviorX: 'contain',
  },
  code: {
    margin: 0,
    padding: '12px 14px',
    borderTop: '1px solid var(--dsw-alias-border-l1)',
    background: 'var(--dsw-alias-bg-layer-2)',
    color: 'var(--dsw-alias-label-primary)',
    fontFamily: 'ui-monospace, SFMono-Regular, Menlo, monospace',
    fontSize: 12,
    lineHeight: 1.5,
    overflow: 'auto',
    maxHeight: 320,
    whiteSpace: 'pre',
  },
  pending: {
    minHeight: 68,
    padding: '16px 14px',
    fontSize: 13,
    lineHeight: 1.5,
    color: 'var(--dsw-alias-label-secondary)',
  },
};

const CARD_CSS = [
  '.dsh-chat-app__action{transition:background-color 120ms ease,color 120ms ease,border-color 120ms ease;}',
  '.dsh-chat-app__action:hover:not(:disabled){background:var(--dsw-alias-bg-layer-2);}',
  '.dsh-chat-app__action:active:not(:disabled){transform:translateY(1px);}',
  '.dsh-chat-app__action:focus-visible{outline:2px solid var(--dsw-alias-brand-primary);outline-offset:2px;}',
  '@media(prefers-reduced-motion:reduce){.dsh-chat-app__action{transition:none;}}',
].join('');

/** One `chat_app` card. */
function ChatAppCard(props) {
  const meta = props.phase === 'result' && props.block.meta
    && typeof props.block.meta === 'object' && props.block.meta.v === 1
    ? props.block.meta
    : null;
  const failed = props.phase === 'result' && props.block.isError === true;

  const useInput = typeof props.useInput === 'function' ? props.useInput : noopHook;
  const draft = useInput((state) => (state && typeof state.draft === 'string' ? state.draft : ''));

  const [height, setHeight] = React.useState(() => clampHeight(meta ? meta.height : FALLBACK_HEIGHT, FALLBACK_HEIGHT));
  const [runtimeError, setRuntimeError] = React.useState('');
  const [status, setStatus] = React.useState('');
  const [showCode, setShowCode] = React.useState(false);
  const [narrow, setNarrow] = React.useState(false);
  const [wideContent, setWideContent] = React.useState(false);
  const [contentWidth, setContentWidth] = React.useState(0);
  const [showMoreHint, setShowMoreHint] = React.useState(false);
  const [wideView, setWideView] = React.useState(false);
  const [revision, setRevision] = React.useState(0);
  const frameRef = React.useRef(null);
  const rootRef = React.useRef(null);
  const reportsRef = React.useRef(0);
  const latest = React.useRef(null);
  const sourceId = `chat-app-source-${String(props.callId || 'app').replace(/[^a-zA-Z0-9_-]/g, '_')}`;

  latest.current = { meta, draft, props };

  const frameDocument = React.useMemo(
    () => (meta === null ? '' : buildDocument(meta, readTheme(rootRef.current))),
    [meta, revision],
  );

  const handleMessage = React.useCallback((message) => {
    const current = latest.current;
    switch (message.type) {
      case 'height':
        setShowMoreHint(typeof message.height === 'number' && message.height > Math.min(MAX_HEIGHT, window.innerHeight * 0.8));
        setHeight(clampHeight(message.height, FALLBACK_HEIGHT));
        setWideContent(message.wide === true);
        setContentWidth(typeof message.width === 'number' ? message.width : 0);
        break;
      case 'ready':
        setRuntimeError('');
        setStatus('');
        break;
      case 'status':
        if (typeof message.error === 'string' && message.error !== '') setRuntimeError(message.error);
        else if (message.mounted === true) setRuntimeError('');
        break;
      case 'error':
        setRuntimeError(String(message.message === undefined ? 'The app crashed.' : message.message));
        break;
      case 'report': {
        if (current === null || current.meta === null) break;
        const mode = current.meta.report === 'draft' || current.meta.report === 'off' ? current.meta.report : 'auto';
        if (mode === 'off') {
          setStatus('Reporting is turned off for this app.');
          break;
        }
        if (message.gesture !== true) {
          setStatus('No interaction detected; nothing was sent.');
          break;
        }
        if (reportsRef.current >= MAX_REPORTS) {
          setStatus('Report limit reached. Restart the app to reset it.');
          break;
        }
        const text = formatReport(current.meta.title, message.value);
        const actions = current.props.inputActions;
        if (actions === undefined || actions === null) {
          copyText(text);
          setStatus('Copied to clipboard.');
          break;
        }
        const liveDraft = typeof current.draft === 'string' ? current.draft : '';
        if (mode === 'auto' && liveDraft.trim() === '') {
          reportsRef.current += 1;
          setStatus('Sent to chat.');
          actions.setDraft(text);
          actions.submit();
          break;
        }
        reportsRef.current += 1;
        setStatus('Added to your draft.');
        actions.setDraft(liveDraft.trim() === '' ? text : `${liveDraft}\n\n${text}`);
        break;
      }
      case 'link': {
        const href = typeof message.href === 'string' ? message.href.trim() : '';
        if (href === '') break;
        if (/^https?:\/\//i.test(href)) {
          window.open(href, '_blank', 'noopener,noreferrer');
          break;
        }
        const openFile = current && current.props.openFile;
        if (typeof openFile === 'function') openFile(href);
        break;
      }
      default:
        break;
    }
  }, []);

  const handlerRef = React.useRef(handleMessage);
  handlerRef.current = handleMessage;

  React.useLayoutEffect(() => {
    const root = rootRef.current;
    if (root === null) return undefined;
    const updateWidth = () => {
      const nextNarrow = root.clientWidth > 0 && root.clientWidth < 520;
      setNarrow((current) => current === nextNarrow ? current : nextNarrow);
    };
    updateWidth();
    if (typeof ResizeObserver !== 'function') {
      window.addEventListener('resize', updateWidth);
      return () => window.removeEventListener('resize', updateWidth);
    }
    const observer = new ResizeObserver(updateWidth);
    observer.observe(root);
    return () => observer.disconnect();
  }, [props.phase, meta]);

  const ping = React.useCallback(() => {
    const frame = frameRef.current;
    if (frame === null || frame.contentWindow === null) return;
    try {
      // The card builds its frame before the stored theme settles, so the frame
      // learns the live values here rather than baking a stale palette.
      frame.contentWindow.postMessage({ __dshCard: 1, type: 'hello', theme: readTheme(rootRef.current) }, '*');
    } catch (error) {
      // A detached frame has nothing to answer.
    }
  }, []);

  // Layout effect: the frame starts parsing its srcdoc as soon as it commits, so
  // the listener has to exist before that, not after the next paint.
  React.useLayoutEffect(() => {
    const onMessage = (event) => {
      const frame = frameRef.current;
      if (frame === null || frame.contentWindow === null) return;
      if (event.source !== frame.contentWindow) return;
      const data = event.data;
      if (data === null || typeof data !== 'object' || data.__dshChatApp !== 1) return;
      handlerRef.current(data);
    };
    window.addEventListener('message', onMessage);
    return () => window.removeEventListener('message', onMessage);
  }, []);

  if (props.phase !== 'result') {
    return h('section', { className: 'dsh-chat-app', style: styles.card, 'aria-label': 'Chat app' },
      h('div', { style: styles.pending }, 'Compiling the app…'),
    );
  }

  if (failed) {
    const explanation = resultText(props.block.content) || 'The chat app could not be compiled.';
    return h('section', { className: 'dsh-chat-app', style: styles.card, 'aria-label': 'Chat app failed' },
      h('div', { style: { ...styles.banner, borderBottom: 'none' }, role: 'alert' }, explanation),
    );
  }

  if (meta === null) {
    return h('section', { className: 'dsh-chat-app', style: styles.card, 'aria-label': 'Chat app' },
      h('div', { style: styles.pending }, 'This call carries no renderable payload.'),
    );
  }

  // The original Tool row remains inspectable, but it must not mount a second
  // copy of the interactive frame after the durable Chat Node renders it.
  if (props.transcriptNode !== true) {
    return h('div', { className: 'dsh-chat-app__details', style: styles.pending }, 'Interactive app shown in the conversation.');
  }

  return h('section', { ref: rootRef, className: 'dsh-chat-app', style: styles.card, 'aria-label': meta.title },
    h('style', null, CARD_CSS),
    runtimeError === '' ? null : h('div', { style: styles.banner, role: 'alert' }, runtimeError),
    h('div', { style: styles.frameViewport },
      h('iframe', {
        key: revision,
        ref: frameRef,
        title: meta.title,
        sandbox: 'allow-scripts',
        srcDoc: frameDocument,
        onLoad: ping,
        style: {
          ...styles.frame,
          height,
          width: wideView && (wideContent || narrow)
            ? `${Math.max(640, contentWidth, rootRef.current ? rootRef.current.clientWidth : 0)}px`
            : '100%',
        },
      }),
    ),
    h('div', { style: styles.footer, role: 'group', 'aria-label': 'App controls' },
      showMoreHint ? h('span', { style: styles.status }, 'Scroll inside the app to see more.') : null,
      status === '' ? null : h('span', { style: styles.status, role: 'status', 'aria-live': 'polite', 'aria-atomic': true }, status),
      (wideContent || wideView || (narrow && showMoreHint)) ? h('button', {
        type: 'button',
        className: 'dsh-chat-app__action',
        style: styles.button,
        onClick: () => setWideView((value) => !value),
        'aria-pressed': wideView,
        'aria-label': wideView ? 'Fit app to chat width' : 'Widen app view',
      }, wideView ? 'Fit to chat' : 'Widen view') : null,
      h('button', {
        type: 'button',
        className: 'dsh-chat-app__action',
        style: styles.button,
        onClick: () => setShowCode((value) => !value),
        'aria-expanded': showCode,
        'aria-controls': sourceId,
      }, showCode ? 'Hide code' : 'View code'),
      h('button', {
        type: 'button',
        className: 'dsh-chat-app__action',
        style: styles.button,
        'aria-label': 'Restart app',
        onClick: () => {
          setRuntimeError('');
          setStatus('Restarting…');
          setShowMoreHint(false);
          setWideContent(false);
          setContentWidth(0);
          setWideView(false);
          reportsRef.current = 0;
          setRevision((value) => value + 1);
        },
      }, 'Restart'),
    ),
    showCode ? h('pre', { id: sourceId, role: 'region', 'aria-label': 'App source code', style: styles.code }, meta.source) : null,
  );
}

/** Adapt a durable Chat App Conversation Node to the existing card renderer. */
function ChatAppNode(props) {
  const node = props.node;
  return h(ChatAppCard, {
    ...props,
    callId: node.id,
    toolName: APPLY_KEY,
    phase: 'result',
    block: { meta: node.data.meta, isError: false, content: [] },
    transcriptNode: true,
  });
}

/** Client plugin body: one keyed Tool view. */
function apply(ctx) {
  ctx.uiConversation.events.register(chatAppDefinition);
  ctx.slots.inject('tool.call.toolview', () => ctx.slots.register({
    name: 'tool.call.toolview',
    key: APPLY_KEY,
  }, ChatAppCard));
  ctx.slots.inject('conversation.chat.node', () => ctx.slots.register({
    name: 'conversation.chat.node',
    key: CHAT_NODE_KEY,
  }, ChatAppNode));
}
