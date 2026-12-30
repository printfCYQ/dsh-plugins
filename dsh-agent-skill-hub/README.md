<div align="center">
  <img src="./icon.svg" width="56" height="56" alt="Skill hub icon" />
  <h1>dsh-agent-skill-hub</h1>
  <p><b>A skill hub for DeepSeek Harness — every coding agent's skills and your workspace's skills in two read-only tools, a right-sidebar panel, and the session skill catalog</b></p>

  <p>
    <a href="https://www.npmjs.com/package/dsh-agent-skill-hub"><img alt="npm version" src="https://img.shields.io/npm/v/dsh-agent-skill-hub" /></a>
    <p>
    <a href="https://github.com/printfCYQ/dsh-plugins/stargazers"><img alt="GitHub stars" src="https://img.shields.io/github/stars/printfCYQ/dsh-plugins" /></a>
    <a href="https://opensource.org/licenses/MIT"><img alt="License: MIT" src="https://img.shields.io/badge/License-MIT-yellow.svg" /></a>
    <a href="https://github.com/deepseek-ai/deepseek-harness"><img alt="Supported DSH versions: 0.3.0-rc.5+" src="https://img.shields.io/badge/DSH-0.3.0--rc.5%2B-4d6bfe" /></a>
  </p>

  <p>
    🌏 <a href="./README.zh.md">中文</a> · <a href="./README.md"><b>English</b></a>
  </p>
</div>

---

## Why

Skills pile up across tools: Claude Code keeps them in `~/.claude/skills`, Codex, Cursor, Gemini and a dozen other agents each keep their own root, and the project itself may carry `.agents/skills` or `.dsh/skills`. The model only sees one directory, so a skill installed for another agent is invisible, and "which skills do I actually have here?" means walking the filesystem by hand. This plugin aggregates every well-known root behind one read-only view — for the model as agent tools, for you as a panel, and optionally for the session catalog so `/name` works.

## What it does

| Surface | Behavior |
|---|---|
| `list_skills` tool | Scans the well-known global roots (universal `~/.agents/skills`, Claude Code, Codex, Cursor, Gemini, Windsurf, Copilot and more) plus the workspace's project-level dirs (`<project>/.agents/skills`, `<project>/.dsh/skills`, walking up to the nearest `.git`). Returns name, description, source agent, path, directory/flat shape, symlink status and a `nameValid` flag. Filter by agent (`workspace` matches every workspace source) or keyword. |
| `read_skill` tool | Loads one skill's full SKILL.md (bounded by `maxReadChars`), addressed by path or by unique name. |
| Right-sidebar panel | A "Skills 总览" tab: workspace groups first, collapsible per-agent groups, search, the full SKILL.md body on selection, copy path, broken-link, invalid-name and same-name-shadowing badges, and one-click quoting of `/skill-name` into the active session's composer. |
| Catalog registration | Registers the configured agents' global dirs (`catalogAgents`, default `claude`) and optionally the workspace dirs (`catalogWorkspace`, default off — the shipped filesystem provider already registers the project dirs) into the session skill registry, so those skills render as blue chips, appear in the slash menu, and load via the `skill` tool. |


![Skills panel: workspace groups first, per-agent groups with scan-status badges, and the full SKILL.md body on selection](./docs/screenshots/panel.png)

Scanning happens per call; nothing is written and nothing is watched. Every root is read-only.

## Installation

Requires DSH 0.3.0-rc.5 or later.

**From npm / the plugin market**:

```sh
dsh plugin --profile <your-profile> add dsh-agent-skill-hub@latest
```

Or search *Skill hub* in the DeepSeek Harness plugin market and install with one click.

**From a local directory**: in DeepSeek Harness, open **Plugins → Add plugin** and pick this repository's `dsh-agent-skill-hub/` directory. Or from the command line:

```sh
dsh plugin --profile <your-profile> add /path/to/dsh-agent-skill-hub
```

## Configuration


![Settings → Skill hub: one scan switch per directory, add custom directories with labels](./docs/screenshots/settings.png)

Everything is configurable in **Settings → Skill hub** (per-directory switches, custom directories with labels, workspace scan — changes apply immediately) or in the plugin's config:

| Field | Default | Meaning |
|---|---|---|
| `dirs` | `[]` | One switch per directory: `{ path, enabled, label }` entries (`~` allowed); an entry matching a built-in root toggles it (winning over `disabledAgents`), any other path adds a custom root with `label` as its panel group name. The settings page edits exactly this list. |
| `disabledAgents` | `[]` | Agent ids to skip in the scan, e.g. `['magent', 'qoder']`. |
| `maxDescChars` | `400` | Longest listed description in characters. |
| `maxReadChars` | `60000` | Longest SKILL.md body `read_skill` returns. |
| `workspaceScan` | `true` | Scan the calling session's workspace for project-level skill dirs. |
| `workspaceRoot` | `walk-up` | Place workspace roots at the nearest `.git` ancestor, or use the cwd as-is. |
| `workspaceDirs` | `['.agents/skills', '.dsh/skills']` | Project-relative skill directory segments to scan. |
| `catalogAgents` | `['claude']` | Agents whose global dirs enter the session skill catalog (empty disables the global part). |
| `catalogWorkspace` | `false` | Also register the workspace dirs into the catalog (they follow each session's cwd). |
| `catalogDirs` | `[]` | Extra absolute directories (`~` allowed) registered into the catalog. |
| `catalogRank` | `360` | Catalog rank; lower wins name collisions. |

## Design notes

- One scanner serves all three surfaces (`lib/shared.js`), so the tools, the panel and the catalog always agree on roots and parsing.
- Roots are deduplicated by canonical real path, so a workspace root that resolves to an already-listed global directory is never listed twice.
- The catalog provider filters candidates that would fail the registry's validation (invalid kebab-case `name`, empty `description`) instead of emitting them; the panel marks such skills as `invalid name`.
- A home directory is never treated as a project root, so the global `~/.dsh/skills` and `~/.agents/skills` are not duplicated as "workspace" groups.

## Development

```sh
node .smoke/run.mjs   # 45 assertions over the scanner, the catalog provider, and the stubbed plugin import
```

The smoke harness bootstraps its own stub packages (gitignored) and runs with plain Node — no DSH installation needed.

## License

[MIT](./LICENSE)

<div align="right">

[![](https://img.shields.io/badge/powered_by-dsh-4D6BFE?style=flat-square&logo=deepseek&logoColor=white)](https://github.com/deepseek-ai/deepseek-harness)

</div>
