/**
 * Host half of the chat app bundle: owns the `chat_app` Tool. Compilation is
 * pure and host-side; the program itself only ever runs in a sandboxed frame in
 * the user's browser, so this entry never evaluates authored code.
 * @module @local/dsh-chat-app
 */
import { CompileError, compileChatApp } from './host/compile.js';

export const inject = ['tools'];

const TOOL_NAME = 'chat_app';
const MAX_SOURCE_CHARS = 96_000;
const MAX_DATA_BYTES = 128_000;
const DEFAULT_HEIGHT = 340;
const MIN_HEIGHT = 120;
const MAX_HEIGHT = 900;

const DESCRIPTION = [
  'Render an inline app when seeing a relationship, exploring a value, or making a choice is easier than reading prose. For a simple answer, use text.',
  'Design for one question: open on the useful result or control, not a splash screen. Match the form to the material: align values for comparison, plot change over time, show a working preview for an adjustment.',
  'Use the user’s language, plain labels and units. Let the chat background show through; the host provides outer spacing. Use spacing and type for hierarchy, not an enclosing panel. Reserve accent color for meaning.',
  'Design for a 320px chat column: stack comparisons by criterion instead of squeezing prose into columns; let controls wrap and scale graphics fluidly. Keep labels readable in both themes. Use labeled native controls, visible keyboard focus and a cue besides color for selection.',
  'Keep exploration local. Only report a choice from an explicit user action labeled with its chat effect. The sandbox has no Host or filesystem access; keep the initial view deterministic for transcript replay.',
  'For apps that return values, keep answers in component state and indexed options/results in arrays (objects have no length); handle completion before reading the next item, validate the final result, and pass a JSON-serializable value to report() from an explicit send button.',
].join(' ');

const PARAMETERS = {
  type: 'object',
  properties: {
    title: {
      type: 'string',
      description: 'Short human title shown on the card, for example "Revenue by month".',
    },
    kind: {
      type: 'string',
      enum: ['tsx', 'js', 'html'],
      description: 'tsx/js: default-export a component receiving { data, theme, report }. html: standalone markup using window.dsh.',
    },
    code: {
      type: 'string',
      description: 'Complete single-file program. React/Preact hooks are available. Avoid external dependencies; inline charts and assets so the app works offline.',
    },
    data: {
      description: 'Optional JSON value handed to the program as props.data (tsx/js) or window.dsh.data (html).',
    },
    height: {
      type: 'number',
      description: `Initial card height in CSS pixels, ${MIN_HEIGHT}-${MAX_HEIGHT}. The program can report a better height.`,
    },
    report: {
      type: 'string',
      enum: ['auto', 'draft', 'off'],
      description: 'How a reported value reaches the chat: auto submits when the composer is empty (default), draft only fills the composer, off ignores reports.',
    },
  },
  required: ['title', 'kind', 'code'],
  additionalProperties: false,
};

const OUTPUT_SCHEMA = {
  type: 'object',
  properties: {
    v: { type: 'integer' },
    title: { type: 'string' },
    kind: { type: 'string' },
    language: { type: 'string' },
    source: { type: 'string' },
    code: { type: 'string' },
    data: {},
    height: { type: 'number' },
    report: { type: 'string' },
  },
  required: ['v', 'title', 'kind', 'language', 'source', 'code', 'height', 'report'],
  additionalProperties: false,
};

/** Clamp a requested height into the card range. */
function clampHeight(value) {
  const height = typeof value === 'number' && Number.isFinite(value) ? Math.round(value) : DEFAULT_HEIGHT;
  return Math.min(MAX_HEIGHT, Math.max(MIN_HEIGHT, height));
}

/** Trim a title to a card-sized string. */
function normalizeTitle(value) {
  const title = typeof value === 'string' ? value.trim() : '';
  return (title || 'Chat app').slice(0, 120);
}

/** Count UTF-8 bytes without trusting the string length. */
function byteLength(value) {
  return typeof value === 'string' ? Buffer.byteLength(value, 'utf8') : 0;
}

/** Human size for the model-facing receipt. */
function formatSize(bytes) {
  return bytes < 1024 ? `${bytes} B` : `${(bytes / 1024).toFixed(1)} KB`;
}

/**
 * Compile the arguments of one `chat_app` call into the durable payload the
 * card renders. Throws {@link CompileError} with a fixable message on bad input.
 */
function buildPayload(args) {
  const title = normalizeTitle(args.title);
  const kind = args.kind;
  const source = typeof args.code === 'string' ? args.code : '';
  if (source.trim() === '') throw new CompileError('code is empty. Pass the complete program.');
  if (source.length > MAX_SOURCE_CHARS) {
    throw new CompileError(`code is ${source.length} characters; the limit is ${MAX_SOURCE_CHARS}. Split the work or draw less.`);
  }
  let data = args.data === undefined ? null : args.data;
  if (typeof data === 'string') {
    // Models often pass the JSON as text; accept both spellings.
    try {
      data = JSON.parse(data);
    } catch (error) {
      // Not JSON: keep the literal string, which is still valid data.
    }
  }
  if (data !== null && byteLength(JSON.stringify(data)) > MAX_DATA_BYTES) {
    throw new CompileError(`data is larger than ${formatSize(MAX_DATA_BYTES)}. Summarize or aggregate it first.`);
  }
  const compiled = compileChatApp({ kind, source });
  return {
    v: 1,
    title,
    kind,
    language: compiled.language,
    source,
    code: compiled.code,
    data,
    height: clampHeight(args.height),
    report: args.report === 'draft' || args.report === 'off' ? args.report : 'auto',
  };
}

export function apply(ctx) {
  ctx.effect(() => ctx.tools.register({
    name: TOOL_NAME,
    description: DESCRIPTION,
    parameters: PARAMETERS,
    isConcurrencySafe: () => true,
    output: {
      schema: OUTPUT_SCHEMA,
      render(_args, value) {
        const receipt = value.v === 1
          ? `Rendered "${value.title}" (${value.kind} to ${value.language}, ${formatSize(byteCount(value.code))} running code). The card is live in the transcript, and nothing ran on the Host.`
          : 'Rendered a chat app.';
        return [{
          type: 'text',
          text: [
            receipt,
            'If the user interacts with it, their reported value arrives as the next user message; answer from that value rather than assuming what they clicked.',
          ].join(' '),
        }];
      },
      presentationMeta(_args, value) {
        return value;
      },
    },
    async execute(args) {
      return buildPayload(args);
    },
  }), 'chat-app: chat_app tool');
}

/** Byte count of compiled code, for the receipt only. */
function byteCount(code) {
  return byteLength(typeof code === 'string' ? code : '');
}
