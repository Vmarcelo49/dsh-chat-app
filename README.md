# Chat Apps for DeepSeek Harness

A DeepSeek Harness (DSH) bundle that renders interactive mini programs inside the chat transcript.

The model calls one tool, `chat_app`, with a React/TSX component, plain JavaScript, or an HTML document. DSH compiles it and mounts it in a sandboxed frame in your browser, and turns what you do with it into a chat message.

This is a feature inspired by ChatGPT's online chat, where the assistant can answer with a live, interactive artifact instead of a wall of text — a chart you can hover, a comparison you can read side by side, a small tool you can operate. The difference here: the artifact is compiled and rendered by your own Harness, runs entirely in your browser, and its result comes back to the model as your next message.

- No Host execution: authored code only ever runs in the browser frame.
- The compiled program travels in the tool result `meta`, so the card replays from the session log after a reload.
- `report(value)` from a user gesture becomes your next chat message, or a composer draft.
- The app is a result in the conversation, not a work detail. You can use it with **Work details** set to **Compact**, without expanding the tool call.
- Cards blend into the conversation: same background, no enclosing border, with breathing room around titles.

## Example

A Flappy Bird clone, built by the model from a single `chat_app` call and played right inside the transcript:

![A Flappy Bird clone running inside a DSH chat card](docs/flappy-bird-example.png)

## Install

Requirements: DeepSeek Harness 0.2.3-alpha.3 or newer. Node.js 20+ is only needed to rebuild from source; the prebuilt artifacts need nothing.

1. Clone this repository somewhere permanent, for example `~/dsh-plugins/dsh-chat-app`.
2. In DSH, open **Plugins** in the sidebar.
3. Click **Add plugin** and choose the cloned folder (the one containing `package.json`).
4. Enable it if asked. Client-side changes reload with the page; Host-side changes need a DSH restart.

Or ask your agent to install the bundle with the `plugin_manager` tool, `install_bundle`, targeting the absolute folder path.

You do not need `npm install` to use the plugin: `client.js`, `build/runtime.js`, and `host/compile.js` are already built, and the bundle runs without `node_modules`.

## First run

Ask the model:

> Render the Japanese flag as a small chat app.

It should call `chat_app` and an SVG card appears in the transcript. Scroll it, and if a program is taller than the visible area the card tells you to scroll inside it; on narrow screens it offers **Widen view** / **Fit to chat**.

## Program contract

`kind: "tsx"` or `"js"`: the default export is a component.

```tsx
import { useState } from 'react';

export default function App({ data, theme, report }) {
  const [hours, setHours] = useState(2);
  return (
    <section style={{ padding: 16, color: theme.text, display: 'grid', gap: 12 }}>
      <label htmlFor="hours">Practice time: {hours} h per week</label>
      <input id="hours" type="range" min="1" max="10" value={hours}
        onInput={event => setHours(Number(event.currentTarget.value))} />
      <p>Over {data.weeks} weeks: <strong>{hours * data.weeks} hours</strong></p>
      <button onClick={() => report({ hoursPerWeek: hours, weeks: data.weeks })}>
        Send this plan to chat
      </button>
    </section>
  );
}
```

For this example, pass `data: { "weeks": 4 }`. Moving the slider previews the result without sending messages; the button is the only chat action. For a read-only visual, omit the button and use `report: "off"`.

Available imports: `react`, `react/jsx-runtime`, `preact`, `preact/hooks`, `react-dom` (`createPortal` only). JSX compiles with a `__jsx` pragma, so locally named `h` variables are safe.

`kind: "html"`: the source is the frame body; `window.dsh.report(value)`, `window.dsh.data` and `window.dsh.theme` are available.

`report` only counts from a trusted user gesture (click, key press) within the last three seconds. Without one the card ignores it, so a widget cannot spam the session on mount.

## Security model

The frame is `<iframe sandbox="allow-scripts">` with no `allow-same-origin`: an opaque origin with no access to the application, its storage, cookies, or session. It can still make network requests and render anything, so treat rendered programs like any other model output.

## Layout

| Path | Role |
|---|---|
| `index.js` | Host plugin: registers the `chat_app` tool, validates args, builds the durable payload |
| `host/compile.js` | Built: TS/TSX/JS compilation and syntax validation (sucrase, inlined) |
| `client.js` | Built: module-loader artifact with the card and the in-frame runtime |
| `src/host/compile.js` | Source of the compile step |
| `src/client/card.js` | Card: sandboxed frame, footer controls (status, code, restart), height sync, error surface, report bridge |
| `src/runtime/entry.js` | In-frame runtime: preact + hooks, `window.dsh`, height/gesture/console bridge |
| `build.mjs` | Bundles the three artifacts above |
| `test/*.mjs` | Headless tests (jsdom, react-dom/server) and Playwright probes against the live GUI |

## Build and test

```sh
npm install
node build.mjs
node test/smoke.mjs   # compile -> evaluate -> render
node test/runtime.mjs # in-frame runtime in jsdom
node test/card.mjs    # module loader -> card markup -> boot the frame document
```

Live checks need the GUI running on `http://127.0.0.1:3080`:

```sh
node test/final-check.mjs
```

Install or reinstall in the profile with the `plugin_manager` tool, `install_bundle`, target this directory. Host-side changes (`index.js`, `host/compile.js`) need a DSH restart; client changes reload with the page.

## Known limits

- The widget cannot call DSH tools or the model; `report` is the only channel back.
- No state survives a re-render: carry the state you need in the report payload and pass it back as `data`.
- Theme values are read when the frame loads; a theme switch while a card is on screen does not repaint it.
- A program that renders nothing reports that as an error instead of showing an empty card.

## License

MIT