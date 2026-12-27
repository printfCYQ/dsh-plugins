<div align="center">
  <img src="./dsh-secret-firewall/icon.svg" width="56" height="56" alt="Secret firewall icon" />
  <h1>dsh-secret-firewall</h1>
  <p><b>A secret firewall for DeepSeek Harness — mask keys and tokens in tool results and step messages, and confirm before tools read sensitive files</b></p>

  <p>
    <a href="https://github.com/printfCYQ/dsh-secret-firewall/actions"><img alt="CI" src="https://img.shields.io/badge/CI-local%20smoke%20tests-blue" /></a>
    <a href="https://github.com/printfCYQ/dsh-secret-firewall/stargazers"><img alt="GitHub stars" src="https://img.shields.io/github/stars/printfCYQ/dsh-secret-firewall" /></a>
    <a href="https://opensource.org/licenses/MIT"><img alt="License: MIT" src="https://img.shields.io/badge/License-MIT-yellow.svg" /></a>
    <a href="https://github.com/deepseek-ai/deepseek-harness"><img alt="Supported DSH versions: 0.3.0-rc.5+" src="https://img.shields.io/badge/DSH-0.3.0--rc.5%2B-4d6bfe" /></a>
  </p>

  <p>
    🌏 <a href="./README.zh.md">中文</a> · <a href="./README.md"><b>English</b></a>
  </p>
</div>

---

## Why

Agents read configuration files, run shells, and echo everything they see into the session log. Once an API key, token, or private key enters the context, it stays there: every later request carries it to the cloud provider, forks and replays inherit it, and content filters may start rejecting your turns. This plugin keeps credential-shaped text out of the session in the first place — without taking away your ability to inspect a sensitive file when you actually need to.

## What it does

| Layer | Seam | Behavior |
|---|---|---|
| Read guard | `tools/pre-execute` | Before the `read` tool or the `bash` / `pwsh` shells dispatch, their arguments are tokenized and matched against sensitive-path patterns (`.env`, `id_rsa*`, `*.pem`, `.aws/credentials`, …). A match **asks you** (default) or denies, per configuration. Allow-listed paths (`.env.example`, `*.pub`, …) pass silently. The outer `run_code` program call is skipped. |
| Result masking | `tools/execute` | Every normalized tool result has its text blocks, JSON value, error message, meta, and deferred contexts masked before they enter the session: GitHub / GitLab / Slack tokens, `sk-`-style API keys, AWS access keys, Google API keys, JWTs, Bearer headers, `KEY=value` pairs, private key blocks. Masked text is idempotent and deterministic. |
| PTC log copy | `tools/ptc-dispatch-log` | The durable log copy of a `run_code` sub-dispatch outcome is masked with the same patterns. |
| Step-message masking | `agent/pre-step` | Messages entering each step are masked **before they are appended to the session log**, so the durable log and every request derived from it carry the masked text. |

Everything is configurable in **Settings → Secret firewall** (changes take effect immediately, no restart) or in the plugin's config.

## Installation

Requires DSH 0.3.0-rc.5 or later.

**From the plugin market** (after npm publication): search *Secret firewall* in the plugin market and install.

**From a local directory**: in DeepSeek Harness, open **Plugins → Add plugin** and pick this repository's `dsh-secret-firewall/` directory. Or from the command line:

```sh
dsh plugin --profile <your-profile> add /path/to/dsh-secret-firewall
```

**From source**:

```sh
git clone https://github.com/printfCYQ/dsh-secret-firewall.git
dsh plugin --profile <your-profile> add ./dsh-secret-firewall/dsh-secret-firewall
```

## Configuration

| Field | Default | Meaning |
|---|---|---|
| `readGuard` | `ask` | Action when a tool call touches a sensitive path: `ask`, `deny`, or `off`. |
| `neverPolicyAction` | `allow` | What a sensitive-path call does when the session approval policy is `never`. |
| `masking` | `true` | Mask recognized secrets in tool results before they enter the session. |
| `maskMessages` | `true` | Mask secret-shaped text in messages entering each step, at log write time. |
| `maskAllowPaths` | `[]` | Paths whose tool results keep their real values (debugging `.env` with the agent, for example). The read guard still applies. |
| `sensitivePaths` | see below | Sensitive-path wildcard patterns for the read guard. |
| `allowPaths` | see below | Allow-list patterns checked before `sensitivePaths`. |
| `extraPatterns` | `[]` | Additional JavaScript regular expressions, masked as `[REDACTED:custom]`. |

Path patterns are wildcards (`*`, `?`) matched case-insensitively against the full token, its basename, and its last two path segments. Sensitive defaults include `.env`, `.env.*`, `*.pem`, `*.key`, `id_rsa*`, `credentials.json`, `.npmrc`, `.aws/credentials`, `secrets`, and more; allow defaults cover `.env.example`, `*.example`, `*.sample`, `*.template`, and `*.pub`.

## Design notes

- The session log is the source of truth. Masking happens **at write time** (tool results, step messages) so the durable log and every request derived from it agree; the outbound view is a deterministic function of the log plus the plugin's patterns.
- Already-committed history is never rewritten. Text that entered the log before the plugin was installed stays there until compaction folds it away — run `/compact` or start a fresh session to shed old pollution.
- `run_code` sub-dispatch log copies are masked unconditionally: the log payload does not carry the sub-call's path arguments, so exemptions cannot be matched there.

## Development

```sh
node .smoke/run.mjs   # 22 assertions over the guard, masking, exemptions, and live volatile config
```

The smoke harness stubs `@deepseek-ai/schemastery` and `@deepseek-ai/dsh-tools`, so it runs with plain Node — no DSH installation needed.

## License

[MIT](./LICENSE)

<div align="right">

[![](https://img.shields.io/badge/powered_by-dsh-4D6BFE?style=flat-square&logo=deepseek&logoColor=white)](https://github.com/deepseek-ai/deepseek-harness)

</div>
