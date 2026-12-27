<div align="center">
  <img src="./dsh-secret-firewall/icon.svg" width="56" height="56" alt="密钥防火墙图标" />
  <h1>dsh-secret-firewall · 密钥防火墙</h1>
  <p><b>DeepSeek Harness 的密钥防火墙 —— 遮蔽工具结果与步进消息中的密钥令牌,工具读取敏感文件前先向你确认</b></p>

  <p>
    <a href="https://www.npmjs.com/package/dsh-secret-firewall"><img alt="npm version" src="https://img.shields.io/npm/v/dsh-secret-firewall" /></a>
    <a href="https://github.com/printfCYQ/dsh-secret-firewall/stargazers"><img alt="GitHub stars" src="https://img.shields.io/github/stars/printfCYQ/dsh-secret-firewall" /></a>
    <a href="https://opensource.org/licenses/MIT"><img alt="License: MIT" src="https://img.shields.io/badge/License-MIT-yellow.svg" /></a>
    <a href="https://github.com/deepseek-ai/deepseek-harness"><img alt="DSH 0.3.0-rc.5+" src="https://img.shields.io/badge/DSH-0.3.0--rc.5%2B-4d6bfe" /></a>
  </p>

  <p>
    🌏 <a href="./README.zh.md"><b>中文</b></a> · <a href="./README.md">English</a>
  </p>
</div>

---

## 为什么需要它

Agent 会读配置文件、跑 shell,并把看到的一切写进会话日志。API 密钥、令牌、私钥一旦进入上下文就挥之不去:之后每一轮请求都会带着它发往云端,fork 与回放原样继承,内容安全过滤器还可能因此拒绝你的请求。这个插件从一开始就把密钥形状的文本挡在会话之外——同时保留你确实需要查看敏感文件时的能力。

## 四层防御

| 层 | 缝隙 | 行为 |
|---|---|---|
| 读取确认 | `tools/pre-execute` | `read` 工具与 `bash`/`pwsh` shell 派发前,参数分词后匹配敏感路径(`.env`、`id_rsa*`、`*.pem`、`.aws/credentials` 等),命中即**向你确认**(默认)或按配置拒绝;白名单路径(`.env.example`、`*.pub` 等)静默放行;外层 `run_code` 程序调用自动跳过。 |
| 结果脱敏 | `tools/execute` | 每个工具结果的文本块、JSON value、错误信息、meta 与延迟上下文在进会话前脱敏:GitHub/GitLab/Slack token、`sk-` 系 API key、AWS AKIA、Google key、JWT、Bearer 头、`KEY=value`、私钥块。遮蔽幂等且确定。 |
| PTC 日志副本 | `tools/ptc-dispatch-log` | `run_code` 子调用结果的持久日志副本用同一套模式遮蔽。 |
| 步进消息遮蔽 | `agent/pre-step` | 进入每一步的消息在**落日志前**遮蔽——持久日志与之后派生的请求一致携带脱敏文本。 |

全部配置在 **设置 → 密钥防火墙**(改值立即生效,无需重启)或插件配置中调整。

## 安装

需要 DSH 0.3.0-rc.5 及以上。

**从 npm / 插件市场**:

```sh
dsh plugin --profile <你的profile> add dsh-secret-firewall@latest
```

或在 DeepSeek Harness 的插件市场搜索 *Secret firewall* 一键安装。

**从本地目录**:DeepSeek Harness 中打开 **插件 → 添加插件**,选择本仓库的 `dsh-secret-firewall/` 目录;或命令行:

```sh
dsh plugin --profile <你的profile> add /path/to/dsh-secret-firewall
```

## 配置

| 字段 | 默认 | 含义 |
|---|---|---|
| `readGuard` | `ask` | 工具调用触及敏感路径的动作:`ask` 询问、`deny` 拒绝、`off` 关闭。 |
| `neverPolicyAction` | `allow` | 会话审批策略为 `never` 时,敏感路径调用的处理方式。 |
| `masking` | `true` | 工具结果进入会话前遮蔽识别到的密钥。 |
| `maskMessages` | `true` | 进入每一步的消息在落日志前遮蔽密钥形状文本。 |
| `maskAllowPaths` | `[]` | 这些路径的工具结果保留真实值(例如让 agent 帮你调试 `.env`);读取确认仍然生效。 |
| `sensitivePaths` | 见下 | 读取守卫的敏感路径通配模式。 |
| `allowPaths` | 见下 | 在 `sensitivePaths` 之前检查的白名单模式。 |
| `extraPatterns` | `[]` | 额外的 JavaScript 正则,命中内容遮蔽为 `[REDACTED:custom]`。 |

路径模式支持 `*`、`?` 通配,大小写不敏感,对完整 token、basename 与末两级路径段分别匹配。敏感路径默认含 `.env`、`.env.*`、`*.pem`、`*.key`、`id_rsa*`、`credentials.json`、`.npmrc`、`.aws/credentials`、`secrets` 等;白名单默认含 `.env.example`、`*.example`、`*.sample`、`*.template`、`*.pub`。

## 设计说明

- 会话日志是唯一事实来源。遮蔽发生在**写入时**(工具结果、步进消息),持久日志与派生请求保持一致;出站视图是"日志 + 插件模式"的确定函数。
- 已提交的历史从不回溯改写。插件安装之前进入日志的文本会留到压缩折叠为止——跑一次 `/compact` 或新开会话即可摆脱旧污染。
- `run_code` 子调用的日志副本无条件遮蔽:日志载荷不带子调用的路径参数,无法匹配豁免。

## 开发

```sh
node .smoke/run.mjs   # 22 项断言:守卫、脱敏、豁免、volatile 实时配置
```

冒烟测试桩掉了 `@deepseek-ai/schemastery` 与 `@deepseek-ai/dsh-tools`,纯 Node 即可运行,无需安装 DSH。

## 许可证

[MIT](./LICENSE)

<div align="right">

[![](https://img.shields.io/badge/powered_by-dsh-4D6BFE?style=flat-square&logo=deepseek&logoColor=white)](https://github.com/deepseek-ai/deepseek-harness)

</div>
