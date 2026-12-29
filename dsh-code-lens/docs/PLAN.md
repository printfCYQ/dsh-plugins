# dsh-code-lens · 迭代计划

> 配套设计见 [DESIGN.md](./DESIGN.md)。原则：每版独立可发布、可回退；先验证契约再堆功能（防火墙 wiki 的"复现路径"经验）。

## 0. 开工前置检查（半天内，全部通过才动代码）

| # | 检查 | 方法 | 通过标准 |
|---|---|---|---|
| P1 | 确认运行版本，定 `engines.dsh` | `Runtime.getVersion`（cordis_inspect） | engines 精确覆盖运行版本 |
| P2 | fence 层"裸通过"真机验证 | 先只发一个 `return children` 的通配层（order: -10），装进 profile | 会话渲染与安装前逐像素一致；无 `slot entry crashed` |
| P3 | 派发键推导确认 | 读 primitives `render.tsx` 中 fence 派发逻辑 | 明确 `action-card` 等特殊键的来源，写进排除逻辑 |
| P4 | configForms 契约确认（V3 早期再细查，此处只登记） | inspect Client Service `configForms`（若目录未列出则标注路线 A 待定） | 记录结论，决定 V3 路线 A/B |

## 1. V1 — 折叠（核心增量，纯 Client）

**目标**：长代码块一键收拢/展开；其余一切保持宿主原样。

| 任务 | 产出 | 规模 |
|---|---|---|
| T1 包骨架 | package.json / cordis.patch.yml / index.js / client.js 空壳 / icon.svg / locale meta / DETAIL.md / preview.svg | 小 |
| T2 locale 词典 | `code-lens` 命名空间 zh/en 词典注册与 `t` 注入 | 小 |
| T3 `planLens` 决策函数 | 纯函数：行数统计、阈值判断、math/流式排除；**冒烟断言覆盖**（.smoke 自举桩，纯 Node 跑） | 小 |
| T4 折叠交互 | max-height 裁剪 + 底部渐隐 + 展开/收起按钮；aria-expanded/controls；主题 token 化 | 中 |
| T5 真机端到端 | 长块/短块/流式/math/diff 五类场景 + 明暗主题 + 中英切换 + 插件启停回归 | 中 |
| T6 发布 | npm publish → awesome-dsh-plugin 收录 yml（url 指向 `/tree/main/dsh-code-lens` 子目录、`name#子名`、512 PNG 图标）；双语 README + dsh 徽章 + tag/release + CI | 中 |

**验收**：DESIGN.md 第 6 节 V1 验收逐条通过；冒烟全绿（CI 纯 Node 可跑）。

## 2. V2 — 信息与行号

**目标**：meta 信息条 + 行号开关；视觉打磨。

| 任务 | 产出 |
|---|---|
| T7 meta 信息条 | `k=v` 解析（title 优先）、原样回退、省略号截断 |
| T8 CSS 行号 | `.cl-linenum` 镜像宿主 numbered 规则；宽度变量按行数计算；diff/patch 无行号入口 |
| T9 条内开关 | 行号小开关（常驻或 hover 显现，真机定稿）；与宿主换行开关的视觉协调 |
| T10 打磨与回归 | 长会话滚动性能抽查（折叠层不引发额外重排）；五类场景回归 + 冒烟扩充 |

**验收**：DESIGN.md 第 6 节 V2 验收逐条通过。

## 3. V3 — 偏好与设置

**目标**：阈值、行号默认、排除语言可配置并持久化。

| 任务 | 产出 |
|---|---|
| T11 路线落定 | 按 P4 结论：A = configForms + `settings.general.group.display.item` 行（纯 Client）；B = Host Config（`.volatile()`）+ settings.section 整页（防火墙 V4 模式） |
| T12 设置 UI | 对应路线的表单；文案全走 locale |
| T13 折叠记忆（可选） | 用户手动展开过的块在同一会话内保持展开（内存态，不落盘） |

**验收**：改设置即时生效（或按路线说明的生效语义）；卸载插件不留孤儿配置。

## 4. V4 — 联动候选（逐项验证后再排期，不承诺）

- `conversation.chat.assistant-actions` 加"复制为 ```fence"（list 槽，replaceRisk none，契约已知）。
- 代码块全屏查看：`shell.overlay`（需确认已知位置的覆盖层合规性）。
- 视需求评估：按语言记忆折叠偏好、`meta` 深解析（折叠到指定行等）。

## 5. 发布清单（每版通用）

1. `node .smoke/run.mjs` 全绿（自举桩，裸 Node 可跑）。
2. 版本号、`engines.dsh`、双语 README（截图用 `docs/preview.svg` 风格）、CHANGELOG 段落。
3. npm publish（2FA OTP 交互式；发布后用无缓存 registry 直查确认，勿信 `npm view` 缓存——防火墙 wiki 教训）。
4. awesome-dsh-plugin 收录 yml：url 指向子目录、name 加 `#子名`、文件名 slug 规则；门禁是定时复跑，修完等复跑别重开 PR。
5. GitHub：V 标签 + Release，CI 全绿，dsh 徽章。
