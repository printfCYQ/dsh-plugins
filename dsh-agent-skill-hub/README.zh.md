<div align="center">
  <img src="./icon.svg" width="56" height="56" alt="Skill hub icon" />
  <h1>dsh-agent-skill-hub</h1>
  <p><b>DeepSeek Harness 的技能枢纽 —— 全部 Coding Agent 的技能与工作区技能,汇成两个只读工具、一个右侧栏面板和会话技能目录</b></p>

  <p>
    <a href="https://www.npmjs.com/package/dsh-agent-skill-hub"><img alt="npm version" src="https://img.shields.io/npm/v/dsh-agent-skill-hub" /></a>
    <p>
    <a href="https://github.com/printfCYQ/dsh-plugins/stargazers"><img alt="GitHub stars" src="https://img.shields.io/github/stars/printfCYQ/dsh-plugins" /></a>
    <a href="https://opensource.org/licenses/MIT"><img alt="License: MIT" src="https://img.shields.io/badge/License-MIT-yellow.svg" /></a>
    <a href="https://github.com/deepseek-ai/deepseek-harness"><img alt="Supported DSH versions: 0.3.0-rc.5+" src="https://img.shields.io/badge/DSH-0.3.0--rc.5%2B-4d6bfe" /></a>
  </p>

  <p>English · 🌏 <a href="./README.zh.md"><b>中文</b></a></p>
</div>

---

## 为什么

技能散落在各个工具里:Claude Code 放 `~/.claude/skills`,Codex、Cursor、Gemini 等十几个 Agent 各有各的目录,项目本身还可能带 `.agents/skills` 或 `.dsh/skills`。模型一次只能看到一个目录,装给别的 Agent 的技能对它完全不可见;想知道"这里到底有哪些技能"只能手动翻文件系统。本插件把所有已知根目录聚合成一个只读视图——对模型是 Agent 工具,对你是一个面板,可选注册进会话目录后 `/名称` 直接可调。

## 它做什么

| 表面 | 行为 |
|---|---|
| `list_skills` 工具 | 扫描各 Agent 的全局技能根(universal `~/.agents/skills`、Claude Code、Codex、Cursor、Gemini、Windsurf、Copilot 等 20 处)加上工作区的项目级目录(`<project>/.agents/skills`、`<project>/.dsh/skills`,向上找最近的 `.git` 为项目根),返回名称、描述、来源 Agent、路径、目录/单文件形态、软链状态和 `nameValid` 标记;可按 agent 过滤(`workspace` 匹配全部工作区来源)或按关键词搜索。 |
| `read_skill` 工具 | 读取一个技能的 SKILL.md 全文(受 `maxReadChars` 限制),按路径或唯一名称定位。 |
| 右侧栏面板 | 「Skills 总览」标签页:工作区分组置顶、按 Agent 分组可折叠、搜索、选中查看 SKILL.md 全文、复制路径、坏链、名称不合规与同名未生效徽章,一键把 `/技能名` 引用进当前会话输入框。 |
| 目录注册 | 把指定 Agent(catalogAgents,默认 `claude`)的全局目录、可选的工作区目录(catalogWorkspace,默认关——DSH 自带 provider 已注册项目级目录)注册进会话技能注册表,这些技能在输入框渲染为蓝色 chip、出现在 / 斜杠菜单、可由 `skill` 工具加载正文。 |

![Skills 面板:工作区分组置顶、按 Agent 分组带状态徽章,选中查看 SKILL.md 全文](./docs/screenshots/panel.png)

每次调用实时扫描;不写入任何目录、不监听任何变化。所有根目录只读。

## 安装

需要 DSH 0.3.0-rc.5 或更高版本。

**从 npm / 插件市场**:

```sh
dsh plugin --profile <你的 profile> add dsh-agent-skill-hub@latest
```

或在 DeepSeek Harness 插件市场搜索 *Skill hub* 一键安装。

**从本地目录**:在 DeepSeek Harness 中打开「插件 → 添加插件」,选择本仓库的 `dsh-agent-skill-hub/` 目录;或命令行:

```sh
dsh plugin --profile <你的 profile> add /path/to/dsh-agent-skill-hub
```


![设置 → Skill hub：每目录一个「扫描」开关，可添加带显示名的自定义目录](./docs/screenshots/settings.png)

## 配置

所有目录开关都可以在「设置 → Skill hub」里调整（每目录独立开关、添加自定义目录、工作区扫描总开关，改完立即生效），也可以直接编辑插件配置：

| 字段 | 默认值 | 含义 |
|---|---|---|
| `dirs` | `[]` | 每个目录一个开关：`{ path, enabled, label }` 条目，允许 `~`；路径命中内置根即开关该根（优先于 `disabledAgents`），其余路径作为自定义目录，`label` 为面板分组名。设置页编辑的正是这份列表。 |
| `disabledAgents` | `[]` | 扫描时跳过的 Agent id,如 `['magent', 'qoder']`。 |
| `maxDescChars` | `400` | 列表里描述的最长字符数。 |
| `maxReadChars` | `60000` | `read_skill` 返回正文的最长字符数。 |
| `workspaceScan` | `true` | 扫描调用方会话的工作区项目级技能目录。 |
| `workspaceRoot` | `walk-up` | 工作区根定位:向上找最近的 `.git`,或直接用当前目录。 |
| `workspaceDirs` | `['.agents/skills', '.dsh/skills']` | 扫描的项目相对技能目录段。 |
| `catalogAgents` | `['claude']` | 全局技能目录进入会话技能目录的 Agent(空列表禁用全局部分)。 |
| `catalogWorkspace` | `false` | 工作区目录也注册进目录(随每个会话的 cwd 变化)。 |
| `catalogDirs` | `[]` | 额外注册进目录的绝对路径目录(允许 `~`)。 |
| `catalogRank` | `360` | 目录注册的优先级;数值小的在重名时胜出。 |

## 设计说明

- 一套扫描器(`lib/shared.js`)同时服务工具、面板和目录注册,三者的根目录与解析规则永远一致。
- 根目录按 canonical 真实路径去重:工作区根若解析到已列出的全局目录,不会重复出现。
- 目录 provider 在扫描期就过滤掉无法通过注册表校验的候选(名称不符 kebab-case、描述为空);面板会把这类技能标为「名称不合规」。
- 家目录永不作为项目根,全局的 `~/.dsh/skills` 与 `~/.agents/skills` 不会被重复当成「工作区」分组。

## 开发

```sh
node .smoke/run.mjs   # 45 项断言:扫描器、目录 provider、桩包下的插件导入
```

冒烟测试自举所需桩包(gitignore),纯 Node 可跑,无需安装 DSH。

## 许可证

[MIT](./LICENSE)

<div align="right">

[![](https://img.shields.io/badge/powered_by-dsh-4D6BFE?style=flat-square&logo=deepseek&logoColor=white)](https://github.com/deepseek-ai/deepseek-harness)

</div>
