# dsh-code-lens · 代码镜头

给 DeepSeek Harness 会话中的 Markdown 代码块加一层"镜头"：折叠超长代码块、展示 fence meta、按需行号。纯客户端插件——宿主的代码渲染（shiki 高亮、流式增量、复制、换行开关）原样保留。

![折叠态实拍：meta chip + 渐隐 + 展开按钮 + 行号沟槽](./screenshots/folded.png)

![展开态实拍：操作条三件套（行号 / 全屏 / 收起）](./screenshots/expanded.png)

## 它做什么

| 能力 | 规则 |
|---|---|
| 折叠 | settled 且超过 40 行的代码块收拢为约 20 行 + 渐隐，"展开全部 / 收起"切换；流式中的块永不折叠 |
| meta 信息条 | info string 里的 `title=...` 以 chip 展示在块上方（引号自动剥除）；其他 meta 原样展示 |
| 行号 | 展开态操作条内的开关；沟槽是纯 CSS 计数器（复制内容永不含行号）；`diff`/`patch` 块不提供行号入口 |
| 偏好 | 设置 → 通用 → 显示：折叠阈值、默认行号、排除语言；经 settings 镜像即时生效，无需重启 |
| 选区复制 | 浮动选区 pill 新增"复制为代码块"：把选中文字包成 ```markdown 围栏写入剪贴板后自动消失 |
| 全屏查看 | 长块操作条新增"全屏"：全屏遮罩层查看代码（复制/关闭按钮，Escape 可关），基于 shell.overlay 通用悬浮层 |
| 折叠记忆 | 会话虚拟化重挂载后保持展开态（内容哈希键、上限 200、仅内存） |
| 滚动锚定 | 展开/收起/行号切换前记录包裹层视口位置，布局 settle 后滚动容器补偿差值，视口不跳 |
| 排除语言 | `math`（settled 后是公式）与 `action-card`（宿主交互卡片）永不包裹 |
| 零侵入默认态 | 不需要增强的块直接渲染宿主 DOM，本插件层不产生任何节点 |
| 复制与查找 | 折叠用 max-height 裁剪，内容仍在 DOM 中：页内查找、复制、宿主复制按钮全部照常 |

## 安装

需要 DSH 0.4.0-rc.1 及以上。

- **npm**：`dsh plugin --profile <profile> add dsh-code-lens@latest`（首发后可用）
- **本地目录**：DeepSeek Harness → 插件 → 添加插件，选择本仓库的 `dsh-code-lens/` 目录。

## 版本路线

- **V1** 折叠（已发布 0.1.0）
- **V2** meta 信息条、CSS 行号 + 开关（已发布 0.2.0）
- **V3** 偏好设置（已发布 0.3.0）：Host 半区声明 `volatile Config` + 自有受保护路由（`/code-lens/api/settings`），客户端模块级 store + 同源 fetch；服务缺席时回退内建默认值
- **V4** 选区复制为代码块、全屏查看器（shell.overlay）、折叠记忆（当前 0.4.0）——全部纯客户端增量
- **V3** 阈值与排除语言可配置（configForms / Host Config 路线按验证结果落定）
- **V4** 候选：assistant-actions "复制为 fence"、代码块全屏查看

设计与宿主契约核实结论见 [DESIGN.md](./DESIGN.md)，迭代计划见 [PLAN.md](./PLAN.md)。

## 兼容性

`engines.dsh: ^0.4.0-rc.1`。槽位不存在时插件静默不活动，不做主动探测。不依赖任何 `@deepseek-ai/dsh-*` peer 包。
