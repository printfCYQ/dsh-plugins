# dsh-agent-skill-hub · 技能枢纽

把本机各 Coding Agent 的全局技能目录与当前会话的工作区技能目录,只读聚合给三个表面:模型可调的 `list_skills` / `read_skill` 两个工具、右侧栏「Skills 总览」可视化面板,以及可选的会话技能目录注册(注册后 `/名称` 可直引)。每次调用实时扫描,不写入任何目录。

## 它做什么

| 表面 | 规则 |
|---|---|
| `list_skills` | 一次扫描 20 个全局根(universal `~/.agents/skills`、Claude Code、Codex、Cursor、Gemini、Windsurf、Copilot 等),加上工作区项目级目录(`<project>/.agents/skills`、`<project>/.dsh/skills`,向上找最近的 `.git`);返回名称、描述、来源、路径、目录/单文件形态、软链状态与 `nameValid` 标记;`agent` 参数可筛单一来源(`workspace` 匹配全部工作区来源),`query` 为大小写不敏感的关键词过滤。 |
| `read_skill` | 按路径(推荐)或唯一名称定位一个技能,返回 SKILL.md 全文(受 `maxReadChars` 限制)与来源信息;坏链直接报错。 |
| 右侧栏面板 | 工作区分组置顶、按 Agent 分组可折叠、搜索框实时过滤、选中显示 SKILL.md 全文、复制路径;坏链/软链/名称不合规/同名未生效徽章(同名技能只会有一个副本被会话目录采纳,面板标出实际生效的那份);一键把 `/技能名` 引用进当前会话输入框(会话目录已注册时渲染为 chip,否则作为纯文本由 Agent 用 `read_skill` 跟进)。 |
| 目录注册 | `catalogAgents`(默认 `claude`)的全局目录与可选的工作区目录(`catalogWorkspace`)注册进会话技能注册表;注册后技能在输入框渲染为蓝色 chip、进入 / 斜杠菜单、可由 `skill` 工具加载正文。 |

![Skills 面板实拍:工作区分组置顶、坏链/软链/名称不合规徽章与引用按钮](./screenshots/panel.png)

## 配置


![设置 → Skill hub 实拍：每目录一个「扫描」开关，可添加自定义目录](./screenshots/settings.png)

所有开关在「设置 → Skill hub」页调整（每目录开关、添加目录、工作区扫描，立即生效）；以下为插件配置字段：

| 字段 | 默认 | 说明 |
|---|---|---|
| `dirs` | `[]` | 每个目录一个开关：`{ path, enabled, label }` 条目，允许 `~`；路径命中内置根即开关该根（优先于 `disabledAgents`），其余路径作为自定义目录，`label` 为面板分组名。 |
| `disabledAgents` | `[]` | 扫描时跳过的 Agent id。 |
| `maxDescChars` | `400` | 列表描述最长字符数。 |
| `maxReadChars` | `60000` | `read_skill` 正文最长字符数。 |
| `workspaceScan` | `true` | 是否扫描会话工作区。 |
| `workspaceRoot` | `walk-up` | `walk-up` 向上找最近 `.git`;`cwd` 直接用当前目录。 |
| `workspaceDirs` | 两段默认 | 项目相对技能目录段。 |
| `catalogAgents` | `['claude']` | 进入目录注册的全局根来源。 |
| `catalogWorkspace` | `false` | 工作区目录是否也注册(DSH 自带 provider 已注册项目目录,默认关)。 |
| `catalogDirs` | `[]` | 额外注册进目录的绝对路径。 |
| `catalogRank` | `360` | 目录注册优先级,重名时小值胜出。 |

## 设计说明

- 一套扫描器(`lib/shared.js`)同时服务工具、面板与目录注册,规则永远一致。
- 根目录按真实路径(canonical realpath)去重;家目录永不作为项目根,避免全局目录被重复当成工作区分组。
- 目录 provider 在扫描期过滤无法通过注册表校验的候选(名称不符 kebab-case、描述为空),面板以「名称不合规」徽章提示。
- 面板与宿主之间走 `skillHub/*` Remote(RPC);host 侧缺少网关时,面板不可用但工具照常工作;技能注册表不可用时,目录注册静默降级、面板隐藏「已入目录」徽章。
