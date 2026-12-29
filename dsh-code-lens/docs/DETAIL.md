# dsh-code-lens · 代码镜头

给 DeepSeek Harness 会话中的 Markdown 代码块加一层"镜头"：折叠超长代码块、展示 fence meta、按需行号。纯客户端插件——宿主的代码渲染（shiki 高亮、流式增量、复制、换行开关）原样保留。

## 它做什么

| 能力 | 规则 |
|---|---|
| 折叠 | settled 且超过 40 行的代码块收拢为约 20 行 + 渐隐，"展开全部 / 收起"切换；流式中的块永不折叠 |
| 排除语言 | `math`（settled 后是公式）与 `action-card`（宿主交互卡片）永不包裹 |
| 零侵入默认态 | 不需要增强的块直接渲染宿主 DOM，本插件层不产生任何节点 |
| 复制与查找 | 折叠用 max-height 裁剪，内容仍在 DOM 中：页内查找、复制、宿主复制按钮全部照常 |

## 安装

需要 DSH 0.4.0-rc.1 及以上。

- **npm**：`dsh plugin --profile <profile> add dsh-code-lens@latest`（首发后可用）
- **本地目录**：DeepSeek Harness → 插件 → 添加插件，选择本仓库的 `dsh-code-lens/` 目录。

## 版本路线

- **V1** 折叠（当前）
- **V2** fence meta 信息条、CSS 行号 + 条内开关
- **V3** 阈值与排除语言可配置（configForms / Host Config 路线按验证结果落定）
- **V4** 候选：assistant-actions "复制为 fence"、代码块全屏查看

设计与宿主契约核实结论见 [DESIGN.md](./DESIGN.md)，迭代计划见 [PLAN.md](./PLAN.md)。

## 兼容性

`engines.dsh: ^0.4.0-rc.1`。槽位不存在时插件静默不活动，不做主动探测。不依赖任何 `@deepseek-ai/dsh-*` peer 包。
