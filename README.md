<div align="center">
  <h1>dsh-plugin</h1>
  <p><b>A plugin collection for DeepSeek Harness — one self-contained plugin per directory, independently versioned and published</b></p>
  <p>🌏 English · <a href="./README.zh.md"><b>中文</b></a></p>
</div>

---

## Plugins

| Plugin | What it does | Status |
|---|---|---|
| [dsh-secret-firewall](./dsh-secret-firewall/) | Secret firewall: masks API keys and tokens in tool results and step messages, and confirms before tools read sensitive files; ships its own settings page | [![npm](https://img.shields.io/npm/v/dsh-secret-firewall)](https://www.npmjs.com/package/dsh-secret-firewall) · plugin-market PR open |
| [dsh-code-lens](./dsh-code-lens/) | Code lens: folds long chat code blocks, surfaces fence meta, and adds line numbers on demand; pure client plugin, the host's code rendering stays untouched | [![npm](https://img.shields.io/npm/v/dsh-code-lens)](https://www.npmjs.com/package/dsh-code-lens) · plugin-market PR open |
| [dsh-agent-skill-hub](./dsh-agent-skill-hub/) | Skill hub: aggregates coding agents' global skill directories plus the workspace's project skills as two read-only agent tools, a right-sidebar panel, and optional skill-catalog registration | [![npm](https://img.shields.io/npm/v/dsh-agent-skill-hub)](https://www.npmjs.com/package/dsh-agent-skill-hub) · plugin-market PR open |

## Layout

```
dsh-plugin/
├── dsh-secret-firewall/   # Secret firewall (plugin + repo README + smoke tests)
├── dsh-code-lens/         # Code lens (plugin + design docs + smoke tests)
├── dsh-agent-skill-hub/         # Skill hub (agent tools + panel + catalog registration + smoke tests)
└── .github/workflows/     # CI: syntax checks, manifest validation, smoke tests for both
```

Each plugin directory carries its own manifest (`dsh.bundle` / `dsh.client` in `package.json`), icon, bilingual locale files, and docs; the plugin-market entry points straight at the directory.

## Development

```sh
node dsh-secret-firewall/.smoke/run.mjs   # secret firewall smoke (22 assertions)
node dsh-code-lens/.smoke/run.mjs         # code lens smoke
node dsh-agent-skill-hub/.smoke/run.mjs         # skill hub smoke (45 assertions)
```

The smoke harnesses bootstrap their own stub packages (gitignored) and run with plain Node — no DSH installation needed.

## License

[MIT](./LICENSE)

<div align="right">

[![](https://img.shields.io/badge/powered_by-dsh-4D6BFE?style=flat-square&logo=deepseek&logoColor=white)](https://github.com/deepseek-ai/deepseek-harness)

</div>
