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
| Excluded languages | `math` (renders as a formula) and `action-card` (host interactive cards) are never wrapped |
| Zero-intrusion default | A block the lens does not enhance renders exactly the host's DOM — the layer adds nothing |
| Rendering | Folding clips with `max-height` (content stays findable and copyable), never unmounts the host's block |

## Roadmap

- V1 — folding (this release)
- V2 — fence meta chip, CSS line numbers with a per-block toggle
- V3 — configurable threshold and language exclusions
- V4 — assistant-message actions (candidate)

See [docs/DESIGN.md](docs/DESIGN.md) for the full design and the verified host contracts it rests on.

## Development

```sh
node .smoke/run.mjs   # contract smoke: manifest, patch, client registration, locale parity
```

The harness runs with plain Node — no DSH installation needed.

## License

[MIT](../LICENSE)
