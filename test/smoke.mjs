/**
 * Headless smoke test of the compile-to-render contract, without a browser:
 * compile TSX with the Host step, evaluate it the way the frame runtime does,
 * and render the component with preact's string renderer.
 */
import { render } from 'preact-render-to-string';
import { h, Fragment, createContext } from 'preact';
import * as hooks from 'preact/hooks';
import { compileChatApp } from '../host/compile.js';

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

const React = Object.assign({}, hooks, { createElement: h, Fragment, createContext });
React.default = React;

function evaluate(code) {
  const module = { exports: {} };
  const requireModule = (id) => {
    if (id === 'react' || id === 'preact') return React;
    if (id === 'react/jsx-runtime' || id === 'preact/jsx-runtime') return { jsx: h, jsxs: h, Fragment };
    if (id === 'preact/hooks') return hooks;
    throw new Error(`unexpected import ${id}`);
  };
  const parameters = ['exports', 'module', 'require', '__jsx', 'Fragment', 'React', ...HOOK_NAMES, 'createContext'];
  const values = [module.exports, module, requireModule, h, Fragment, React, ...HOOK_NAMES.map((name) => hooks[name]), createContext];
  new Function(...parameters, code)(...values);
  return module.exports && typeof module.exports === 'object' && 'default' in module.exports ? module.exports.default : module.exports;
}

const source = `import { useMemo, useState } from 'react';

type Point = { label: string; value: number };

export default function App({ data }: { data: { title: string; points: Point[] } }) {
  const [active, setActive] = useState<number | null>(null);
  const total = useMemo(() => data.points.reduce((sum, p) => sum + p.value, 0), [data]);
  return (
    <div>
      <h2>{data.title}</h2>
      <p>total {total}</p>
      <ul>{data.points.map((p, index) => (
        <li key={p.label}>
          <button onClick={() => setActive(index)}>{p.label} {p.value}</button>
        </li>
      ))}</ul>
      {active === null ? <small>pick a bar</small> : <strong>{data.points[active].label}</strong>}
    </div>
  );
}
`;

const { code } = compileChatApp({ kind: 'tsx', source });
const App = evaluate(code);
if (typeof App !== 'function') throw new Error('default export is not a component');

const html = render(h(App, {
  data: { title: 'Revenue', points: [{ label: 'Jan', value: 3 }, { label: 'Feb', value: 5 }] },
  theme: {},
  report: () => {},
}));

const expected = ['<h2>Revenue</h2>', 'total 8', '<li>', 'Jan', 'Feb'];
for (const fragment of expected) {
  if (!html.includes(fragment)) throw new Error(`missing ${fragment} in ${html}`);
}
console.log('smoke ok:', html.replace(/\s+/g, ' ').slice(0, 160));
