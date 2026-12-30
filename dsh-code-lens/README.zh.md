<div align="center">
  <img src="./icon.svg" width="56" height="56" alt="代码镜头图标" />
  <h1>dsh-code-lens · 代码镜头</h1>
  <p><b>DeepSeek Harness 的代码镜头 —— 折叠超长代码块、展示 fence meta、按需行号，宿主代码渲染原样保留</b></p>

  <p>
    <a href="https://www.npmjs.com/package/dsh-code-lens"><img alt="npm version" src="https://img.shields.io/npm/v/dsh-code-lens" /></a>
    <a href="https://github.com/printfCYQ/dsh-plugins/stargazers"><img alt="GitHub stars" src="https://img.shields.io/github/stars/printfCYQ/dsh-plugins" /></a>
    <a href="https://opensource.org/licenses/MIT"><img alt="License: MIT" src="https://img.shields.io/badge/License-MIT-yellow.svg" /></a>
    <a href="https://github.com/deepseek-ai/deepseek-harness"><img alt="DSH 0.4.0-rc.1+" src="https://img.shields.io/badge/DSH-0.4.0--rc.1%2B-4d6bfe" /></a>
  </p>

  <p>🌏 <a href="./README.md"><b>English</b></a> · 中文</p>
</div>

---

## 为什么需要它

Agent 会话里的代码块动辄上百行：翻找要滚很久，关键信息被淹没，等对话结束想回看某个实现还得从头扒。代码镜头给每个 Markdown 代码块加一层"镜头"——**折叠超长块、展示 fence meta、按需行号**——而宿主的代码渲染（shiki 高亮、流式增量、复制、换行开关）原样保留：这是一个纯客户端插件，不碰会话日志，不碰工具链。

![折叠态：meta chip + 渐隐 + 展开按钮 + 行号沟槽](./docs/screenshots/folded.png)

## 功能总览

| 功能 | 行为 |
|---|---|
| 折叠 | settled 且超过阈值的代码块收拢为约 20 行 + 渐隐，"展开全部（N 行）/ 收起"一键切换；流式中的块永不折叠 |
| meta 信息条 | info string 里的 `title=...` 以 chip 展示在块上方（引号自动剥除）；其他 meta 原样展示 |
| 行号 | 展开态操作条内的开关；沟槽是纯 CSS 计数器（复制内容永不含行号）；`diff`/`patch` 块不提供入口 |
| 全屏查看 | 长块操作条"全屏"：框级遮罩层查看完整代码（复制/关闭按钮，Escape 可关） |
| 选区复制 | 浮动选区 pill 新增"复制为代码块"：选中文字包成 ```markdown 围栏写入剪贴板后自动消失 |
| 折叠记忆 | 会话虚拟化重挂载后保持展开态（内容哈希键、上限 200、仅内存） |
| 滚动锚定 | 展开/收起/行号切换保持视口位置——切换前记录块位置，布局变化后滚动容器自动补偿 |
| 偏好设置 | 设置 → 通用 → 显示：折叠阈值、默认行号、排除语言；写入即时生效，无需重启 |

零侵入契约：不需要增强的代码块直接渲染宿主 DOM，插件层不产生任何节点——装与不装，短代码块长得一模一样。

## 安装

需要 DSH 0.4.0-rc.1 及以上。

**从 npm / 插件市场**：

```sh
dsh plugin --profile <你的profile> add dsh-code-lens@latest
```

或在 DeepSeek Harness 的插件市场搜索 *Code lens* 一键安装。

**从本地目录**：DeepSeek Harness 中打开 **插件 → 添加插件**，选择本仓库的 `dsh-code-lens/` 目录；或命令行：

```sh
dsh plugin --profile <你的profile> add /path/to/dsh-code-lens
```

## 使用

### 折叠与展开

超过阈值的已完结代码块自动收拢，底部渐隐提示还有内容；右下角"展开全部（N 行）"一键展开，"收起"复原。流式输出中的块永不折叠；`math`（渲染为公式）与 `action-card`（宿主交互卡片）永不包裹。折叠用 max-height 裁剪——内容仍在 DOM 里，页内查找、复制、宿主复制按钮全部照常。

![展开态：操作条三件套（行号 / 全屏 / 收起）+ 行号沟槽](./docs/screenshots/expanded.png)

### meta 信息条

```ts title=theme-switch.ts 的 info string 会把 `theme-switch.ts` 以 chip 展示在块上方；没有 `title=` 时其他 meta 原样展示。

### 行号与全屏

展开长代码块后，操作条提供三个动作：**行号**（纯 CSS 计数器沟槽，复制内容永不含行号）、**全屏**（框级遮罩查看完整代码，Escape 或点击遮罩关闭）、**收起**。`diff`/`patch` 块不提供行号入口。

![选区复制为代码块](./docs/screenshots/selection.png)

![全屏查看器](./docs/screenshots/fullscreen.png)

### 选区复制为代码块

选中任意正文文字，浮动选区 pill 会在"引用文本"旁多出一个**复制为代码块**：把选中文字包成 ```` ```markdown ```` 围栏写入剪贴板，随后自动清除选区并消失——把结论贴进别的会话或文档时保留代码格式。

### 偏好设置

**设置 → 通用 → 显示** 的最后三行：

| 字段 | 默认 | 含义 |
|---|---|---|
| `thresholdLines` | `40` | 折叠阈值：超过该行数的已完结代码块收拢 |
| `gutterDefault` | `false` | 展开长代码块时默认显示行号沟槽 |
| `excludedLangs` | `[]` | 排除语言：这些语言的代码块永不折叠（逗号分隔） |

![设置页三行偏好](./docs/screenshots/settings.png)

写入即时生效（volatile），无需重启；设置服务不可达时全部回退内建默认值。

## 版本

| 版本 | 主题 |
|---|---|
| [0.1.0](https://www.npmjs.com/package/dsh-code-lens/v/0.1.0) | 折叠：阈值决策、流式/math/action-card 排除、零侵入契约 |
| [0.2.0](https://www.npmjs.com/package/dsh-code-lens/v/0.2.0) | meta 信息条、CSS 行号 + 条内开关 |
| [0.3.0](https://www.npmjs.com/package/dsh-code-lens/v/0.3.0) | 偏好设置：自有受保护路由 + 模块级 store + 通用显示组三行 |
| [0.4.1](https://www.npmjs.com/package/dsh-code-lens/v/0.4.1) | 选区复制为代码块、全屏查看器（shell.overlay）、折叠记忆、滚动锚定 |
| [0.4.2](https://www.npmjs.com/package/dsh-code-lens/v/0.4.2) | 设置行样式自包含——修复新表面/新会话下设置页裸样式（当前版本） |

## 设计说明

- **包裹，不替换**：fence 槽位是 hoc 包裹层，children（宿主代码块）恰好渲染一次，语法高亮/流式/复制全部原样。
- **零侵入默认态**：不需要增强的块直接返回 children 本身，层不产生任何 DOM。
- **设置走自有受保护路由**：`/code-lens/api/settings`（auth required + revision 守卫），客户端模块级 store + 同源 fetch；`configForms` 的模块级 inject 在部分表面不可用，自有路由在桌面与 web 都已验证。
- **会话日志无关**：纯客户端插件，不注册任何宿主监听、不写任何会话事件。

完整设计契约与宿主源码核实结论见 [docs/DESIGN.md](./docs/DESIGN.md)。

## 开发

```sh
node .smoke/run.mjs   # 8 组断言：清单/补丁/注册契约、决策矩阵、渲染形态、宿主路由
```

冒烟测试自举所需桩包（gitignore），纯 Node 即可运行，无需安装 DSH。

## 许可证

[MIT](../LICENSE)

<div align="right">

[![](https://img.shields.io/badge/powered_by-dsh-4D6BFE?style=flat-square&logo=deepseek&logoColor=white)](https://github.com/deepseek-ai/deepseek-harness)

</div>
