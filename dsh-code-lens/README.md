<div align="center">
  <img src="./icon.svg" width="56" height="56" alt="Code lens icon" />
  <h1>dsh-code-lens · Code Lens</h1>
  <p><b>A code lens for DeepSeek Harness — fold long code blocks, surface fence meta, add line numbers on demand, and keep the host's own rendering untouched</b></p>

  <p>
    <a href="https://www.npmjs.com/package/dsh-code-lens"><img alt="npm version" src="https://img.shields.io/npm/v/dsh-code-lens" /></a>
    <a href="https://github.com/printfCYQ/dsh-plugins/stargazers"><img alt="GitHub stars" src="https://img.shields.io/github/stars/printfCYQ/dsh-plugins" /></a>
    <a href="https://opensource.org/licenses/MIT"><img alt="License: MIT" src="https://img.shields.io/badge/License-MIT-yellow.svg" /></a>
    <a href="https://github.com/deepseek-ai/deepseek-harness"><img alt="DSH 0.4.0-rc.1+" src="https://img.shields.io/badge/DSH-0.4.0--rc.1%2B-4d6bfe" /></a>
  </p>

  <p>English · 🌏 <a href="./README.zh.md"><b>中文</b></a></p>
</div>

---

## Why

Code blocks in agent conversations easily run hundreds of lines: finding anything means endless scrolling, and revisiting an implementation after the fact means digging from the top. Code lens adds a lens around every Markdown code fence — **fold long blocks, surface fence meta, add line numbers on demand** — while the host's own rendering (shiki highlighting, incremental streaming, copy, wrap toggle) stays exactly as it is. It is a pure client plugin: no session listeners, no log writes, no tool chain changes.

![Folded state: meta chip, fade, expand pill, line-number gutter](./docs/screenshots/folded.png)

## Features

| Feature | Behavior |
|---|---|
| Folding | Settled blocks beyond the threshold collapse to ~20 lines with a fade; "Expand all (N lines) / Collapse" toggles in place; streaming blocks never fold |
| Meta chip | A `title=...` in the fence info string surfaces as a chip above the block; any other meta shows verbatim |
| Line numbers | A toggle in the expanded block's action row; the gutter is pure CSS (copied text never contains numbers); `diff`/`patch` blocks have no entry |
| Fullscreen viewer | Foldable blocks gain a 全屏 action; the frame-wide overlay shows the fence body with copy and close (Escape works) |
| Copy selection as code block | The floating selection pill gains an action that copies the selected text wrapped in a ```markdown fence, then dismisses itself |
| Folding memory | Expanded blocks stay expanded when the virtualized conversation remounts them (content-keyed, capped, in-memory) |
| Scroll anchoring | Expand/collapse/gutter toggles keep the viewport position — the wrapper's place is captured before the layout change and restored after |
| Preferences | Settings → General → Display: fold threshold, line-numbers default, and excluded languages; writes apply live |

Zero-intrusion contract: a fence the lens does not enhance renders the host's DOM directly — the layer adds no DOM at all. With or without the plugin, short code blocks look identical.

![Settings rows](./docs/screenshots/settings.png)

## Install

Requires DSH 0.4.0-rc.1 or later.

**From npm / the plugin market**:

```sh
dsh plugin --profile <your profile> add dsh-code-lens@latest
```

Or search for *Code lens* in the DeepSeek Harness plugin market and install with one click.

**From a local directory**: in DeepSeek Harness, open **Plugins → Add plugin** and pick this repository's `dsh-code-lens/` directory; or from the command line:

```sh
dsh plugin --profile <your profile> add /path/to/dsh-code-lens
```

## Usage

### Fold and expand

Settled blocks beyond the threshold collapse automatically, with a fade hinting at the hidden tail; "Expand all (N lines)" in the bottom-right corner unfolds in place, "Collapse" folds back. Streaming blocks never fold; `math` (renders as a formula) and `action-card` (host interactive cards) are never wrapped. Folding clips with max-height — the content stays in the DOM, so find-in-page, copy, and the host's copy button all keep working.

![Expanded state: action row (line numbers / fullscreen / collapse) and gutter](./docs/screenshots/expanded.png)

### Meta chip

A ```` ```ts title=theme-switch.ts ```` info string shows `theme-switch.ts` as a chip above the block; without `title=`, any other meta shows verbatim.

### Line numbers and fullscreen

Expanding a long block reveals an action row with three actions: **Line numbers** (a pure CSS counter gutter — copied text never contains numbers), **Fullscreen** (a frame-wide overlay showing the full body; Escape or clicking the backdrop closes), and **Collapse**. `diff`/`patch` blocks have no line-number entry.

![Copy selection as code block](./docs/screenshots/selection.png)

![Fullscreen viewer](./docs/screenshots/fullscreen.png)

### Copy selection as code block

Select any text in the conversation and the floating pill gains **Copy as code block** next to Quote: the selected text is wrapped in a ```` ```markdown ```` fence and written to the clipboard, then the selection clears and the pill dismisses itself — preserving code formatting when you paste a conclusion into another conversation or document.

### Preferences

The last three rows of **Settings → General → Display**:

| Field | Default | Meaning |
|---|---|---|
| `thresholdLines` | `40` | Fold threshold: settled blocks beyond this line count collapse |
| `gutterDefault` | `false` | Show the line-number gutter when a folded block expands |
| `excludedLangs` | `[]` | Excluded languages: blocks in these languages never fold (comma-separated) |

Writes apply live (volatile) — no restart needed; when the settings service is unreachable everything falls back to the built-in defaults.

## Versions

| Version | Theme |
|---|---|
| [0.1.0](https://www.npmjs.com/package/dsh-code-lens/v/0.1.0) | Folding: threshold decisions, streaming/math/action-card exclusions, zero-intrusion contract |
| [0.2.0](https://www.npmjs.com/package/dsh-code-lens/v/0.2.0) | Meta chip, CSS line numbers with a per-block toggle |
| [0.3.0](https://www.npmjs.com/package/dsh-code-lens/v/0.3.0) | Preferences: own protected route + module-level store + three General display rows |
| [0.4.1](https://www.npmjs.com/package/dsh-code-lens/v/0.4.1) | Copy selection as code block, fullscreen viewer (shell.overlay), folding memory, scroll anchoring |
| [0.4.2](https://www.npmjs.com/package/dsh-code-lens/v/0.4.2) | Self-contained settings-row styles — fixes bare styling on fresh surfaces/sessions (current release) |

## Design notes

- **Wrap, don't replace**: the fence slot is a hoc layer; children (the host's code block) render exactly once — highlighting, streaming, and copy are untouched.
- **Zero-intrusion default**: a fence with nothing to show returns the children themselves; the layer adds no DOM.
- **Settings ride an own protected route**: `/code-lens/api/settings` (auth required + revision guard) with a module-level client store and same-origin fetch. The `configForms` module-level inject is unavailable on some surfaces; the own route is verified on both desktop and web.
- **Session-log free**: a pure client plugin — no host listeners, no session events.

Full design contracts and the verified host-source findings live in [docs/DESIGN.md](./docs/DESIGN.md).

## Development

```sh
node .smoke/run.mjs   # 8 groups: manifest/patch/registration contracts, decision matrix, render shapes, host route
```

The harness bootstraps its own stub packages (gitignored) and runs with plain Node — no DSH installation needed.

## License

[MIT](../LICENSE)

<div align="right">

[![](https://img.shields.io/badge/powered_by-dsh-4D6BFE?style=flat-square&logo=deepseek&logoColor=white)](https://github.com/deepseek-ai/deepseek-harness)

</div>
