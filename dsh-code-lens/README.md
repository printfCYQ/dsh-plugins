# dsh-code-lens

A code-lens plugin for [DeepSeek Harness](https://github.com/deepseek-ai/deepseek-harness).

Long code blocks in the chat flow fold into a few lines with an expand/collapse control; fence meta (such as `title=foo.ts`) surfaces as a chip, and line numbers are available on demand. Everything wraps the host's own code rendering — highlighting, streaming, copy, and the wrap toggle behave exactly as before, and a block the lens does not touch renders with zero added DOM.

![Feature preview](docs/preview.svg)

## Install

Requires DSH 0.4.0-rc.1 or later.

**From npm** (after first publish):

```sh
dsh plugin --profile <your profile> add dsh-code-lens@latest
```

**From a local directory**: in DeepSeek Harness, open **Plugins → Add plugin** and pick this repository's `dsh-code-lens/` directory.

## Behavior

| Feature | Rule |
|---|---|
| Folding | Blocks longer than 40 lines fold once the document settles; streaming blocks never fold |
| Meta chip | A `title=...` in the fence info string surfaces as a chip above the block; any other meta shows verbatim |
| Line numbers | A toggle in the expanded block's action row; the gutter is pure CSS (copied text never contains numbers); `diff`/`patch` blocks have no gutter entry |
| Preferences | Settings → General → Display: fold threshold, line-numbers default, and excluded languages; writes apply live through the settings mirror |
| Copy selection as code block | The floating selection pill gains an action that copies the selected text wrapped in a ```markdown fence, then dismisses itself |
| Fullscreen viewer | Foldable blocks gain a 全屏 action; the frame-wide overlay shows the fence body with copy and close (Escape works) |
| Folding memory | Expanded blocks stay expanded when the virtualized conversation remounts them (content-keyed, capped, in-memory) |
| Excluded languages | `math` (renders as a formula) and `action-card` (host interactive cards) are never wrapped |
| Zero-intrusion default | A block the lens does not enhance renders exactly the host's DOM — the layer adds nothing |
| Rendering | Folding clips with `max-height` (content stays findable and copyable), never unmounts the host's block |

## Roadmap

- V1 — folding (released, 0.1.0)
- V2 — fence meta chip, CSS line numbers with a per-block toggle (released, 0.2.0)
- V3 — configurable threshold, gutter default, and language exclusions (released, 0.3.0)
- V4 — selection copy-as-fence, fullscreen viewer, folding memory (this release)

See [docs/DESIGN.md](docs/DESIGN.md) for the full design and the verified host contracts it rests on.

## Development

```sh
node .smoke/run.mjs   # contract smoke: manifest, patch, client registration, locale parity
```

The harness runs with plain Node — no DSH installation needed.

## License

[MIT](../LICENSE)
