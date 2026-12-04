/**
 * Compile one chat app source into something the in-frame runtime can evaluate.
 * TypeScript and JSX are stripped here, on the Host, so a broken widget fails
 * the tool call (and the model can fix it) instead of rendering a blank frame.
 * @module dsh-chat-app/compile
 */
import sucrase from 'sucrase';

/** Thrown when a source cannot be compiled; the message is model-facing. */
export class CompileError extends Error {
  constructor(message) {
    super(message);
    this.name = 'CompileError';
  }
}

const TRANSFORMS = {
  tsx: ['jsx', 'typescript', 'imports'],
  js: ['jsx', 'imports'],
};

/** Argument names the frame runtime supplies to evaluated code. */
const RUNTIME_ARGUMENTS = [
  'exports',
  'module',
  'require',
  '__jsx',
  'Fragment',
  'React',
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
  'createContext',
];

/**
 * Compile a chat app source.
 * @param {{ kind: 'tsx' | 'js' | 'html', source: string }} input - Declared kind and authored source.
 * @returns {{ code: string, language: 'js' | 'html' }} Evaluable JavaScript, or HTML left untouched.
 */
export function compileChatApp(input) {
  const { kind, source } = input;
  if (kind === 'html') return { code: source, language: 'html' };
  const transforms = TRANSFORMS[kind];
  if (transforms === undefined) throw new CompileError(`Unknown kind "${kind}". Use tsx, js, or html.`);

  let code;
  try {
    code = sucrase.transform(source, {
      transforms,
      // A deliberately collision-proof pragma: authored code routinely uses
      // `h` for heights and handles, and shadowing the pragma breaks the render.
      jsxPragma: '__jsx',
      jsxFragmentPragma: 'Fragment',
      production: true,
    }).code;
  } catch (error) {
    const loc = error && error.loc && typeof error.loc.line === 'number'
      ? ` (line ${error.loc.line}, column ${error.loc.column + 1})`
      : '';
    throw new CompileError(`${error && error.message ? error.message : 'Compilation failed.'}${loc}`);
  }

  try {
    // Parses only: nothing runs here, and the frame evaluates the same arguments.
    new Function(...RUNTIME_ARGUMENTS, code);
  } catch (error) {
    throw new CompileError(`The compiled JavaScript does not parse: ${error instanceof Error ? error.message : String(error)}`);
  }
  return { code, language: 'js' };
}
