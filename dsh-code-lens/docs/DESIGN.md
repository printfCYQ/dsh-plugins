# dsh-code-lens · 设计方案

> 代码块增强层：在不动宿主渲染的前提下，给会话里的 Markdown 代码块加折叠、行号、meta 信息条等"镜头"。
> 纯 Client 插件（V1–V2 无 Host 半区），状态：设计定稿，待开工。

## 1. 定位与核心原则

`dsh-code-lens` 是一个 UI 插件，通过 DSH 的 `conversation.chat.markdown.fence` 槽位，在**语言派发的代码块外围加一层包裹**。三条铁律：

1. **包裹，不替换**。children（宿主的代码块渲染，含 shiki 高亮、流式增量、diff 行配色、复制工具栏）原样渲染，且**恰好渲染一次**。绝不重新实现代码渲染。
2. **零侵入为默认态**。一个不需要增强的代码块（未折叠、未开行号）直接返回 `children` 本身——我们的层不产生任何 DOM，对宿主布局零影响。只有真正启用的功能才挂自己的容器。
3. **不碰宿主 DOM**。所有增强通过"自己的容器 + 自己的样式表 + 宿主公开的稳定语义钩子"实现。宿主在 CodeBlock 上明确标注了稳定钩子（`md-code-block` 类、`data-code-block-banner`、`data-code-block-content`），供属主样式使用。

## 2. 已核实的宿主事实（设计依据）

以下事实全部在当前安装（Desktop，client-ui 包 0.4.0-rc.1）的源码与运行时中核实：

| # | 事实 | 证据 |
|---|---|---|
| F1 | fence 槽位是 `hoc` 型包裹层，`replaceRisk: wraps-owner-content`；注册项为 `id`（新 id 加一层）/ `key`（派发键=语言词，省略=通配所有派发）/ `order`（嵌套层级，升序，最小者最外）；**children 必须恰好渲染一次**，省略 children 即替换内容 | `cordis_inspect` Slots.listSubTree 根 `conversation.chat.markdown.fence` |
| F2 | 派发给层的 ownerProps 是 `MarkdownDelegateFenceInfo { lang, code, streaming, meta? }`；`lang` 是 info string 首词小写（`c++`→`c`），`meta` 是语言词之后的信息串 | primitives `src/client/markdown/MarkdownDelegate.tsx`（类型权威定义） |
| F3 | 层组件还可拿到标准 hooks（`useTheme`、`useMediaQuery`、`useMobile`、`useSession`…）和 `t`（注册时带 `locale: NS` 即注入该命名空间的翻译函数） | 同上 inspect 输出的 `standardProps`；chat `src/client/fence/FenceLayers.tsx` 的 `PropsLocale<'chat'>` |
| F4 | 已被官方占用的派发键：`math`、`diff`、`patch`（另有 `action-card` 占用者）；官方层为 `MathFenceLayer`（settled 后替换为公式）与 `DiffFenceLayer`（替换为 diff 行块），均 priority 0 | inspect `occupants`；chat `src/client/fence/register.ts` |
| F5 | 宿主代码块**已自带**：语言横幅 + 复制按钮（复制确认 1s）、CodeToolbar（代码标签 + 复制 + 换行开关；chat 通过 `markdownLabels` 传入 `toolbarLabels`，即 chat 表面已有换行开关）、diff 行配色、流式增量高亮、**行号能力**（`lineNumbers` prop，chat 未启用） | primitives `src/client/markdown/CodeBlock.tsx`、`FenceBlocks.tsx`；chat `src/client/markdown-labels.ts` |
| F6 | 行号沟槽是纯 CSS 计数器实现：`counter-reset` 于 `code`，每行 `.line` 为块级 + `padding-inline-start` + `::before` 计数器，宽度走 `--dsl-code-block-line-number-width` 变量。规则可镜像到我们自己的包裹类下 | primitives `src/client/markdown/CodeBlock.module.css` `.numbered` 段 |
| F7 | 客户端 locale 机制：`ctx.locale.register(NS, { zh, en, … })` 注册词典，`ctx.locale.bind(NS)` 取 `t`；槽位注册对象带 `locale: NS` 则层组件收到 `t` prop | chat `src/client/apply.ts` L158、`src/client/locale.ts` |
| F8 | 客户端插件形态：`window.__ModuleLoader__.load({ id, factory(require) })`；`inject` 声明激活顺序（只写目标表面必存在的服务）；React 来自浏览器模块表 | chat `package.json` `dsh.client`；dsh-doc 装饰模板 |
| F9 | 客户端设置有轻量路线：`configForms` 服务（chat 的 `ctx.configForms.get(NS)` 用法）+ `settings.general.group.display.item` 槽位；比"Host 受保护路由 + settings.section 整页"轻 | chat `src/client/apply.ts`（`CHAT_SETTINGS_NAMESPACE`、LinkOpeningRow） |
| F10 | 槽位渲染崩溃即弃选（条目从导航/流中消失），控制台唯一线索 `slot entry crashed in '<slot>'` | 上一个插件（密钥防火墙）的实测教训，wiki 已记录 |

**推论**：复制按钮、语言标签、换行开关宿主已有 → 我们**不做**这三样；行号能力宿主有但 chat 没开，且我们无法给 children 传 props → 用 F6 的 CSS 镜像实现，是零 DOM 侵入的正解；折叠与 meta 信息条宿主完全没有 → 是我们的核心增量。

## 3. 功能范围

| 功能 | 说明 | 版本 |
|---|---|---|
| 长代码块折叠 | settled 且行数 > 阈值（默认 40）时收拢为约 20 行 + 底部渐隐，"展开全部（N 行）/收起"按钮；流式中永不折叠 | V1 |
| meta 信息条 | `meta` 非空时显示（如 `title=foo.ts`、`icon=…`），解析 `k=v` 优先展示 title，否则原样 | V2 |
| 行号开关 | 条内小开关，CSS 计数器沟槽镜像宿主规则；复制内容不含行号（纯 CSS 天然满足） | V2 |
| 语言排除名单 | 内置排除 `math`（settled 后是公式，折叠无意义）；用户可加（V3 起可配置） | V1 内置 math，V3 可配 |
| 偏好持久化 | 阈值、行号默认值、排除语言；路线 A：`configForms`（F9，纯客户端）；路线 B：Host Config + settings.section（防火墙 V4 模式，兜底） | V3 |
| 联动候选 | `conversation.chat.assistant-actions` 加"复制为 ```fence"；代码块全屏查看（`shell.overlay`）——开工前逐项验证可行性，不承诺 | V4 |

**明确不做**：语法高亮主题（shiki 已覆盖且流式增量是宿主核心性能路径）、复制按钮/换行开关（宿主已有）、修改宿主横幅文案、任何 DOM 直写或对 `document.body` 的挂载。

## 4. 架构

### 4.1 包结构（对照官方装饰模板 + 密钥防火墙的发布经验）

```
dsh-code-lens/
├── package.json          # exports: . / ./client / ./locale/*.json / ./icon；dsh.client + dsh.bundle
├── cordis.patch.yml      # insert: id dsh-code-lens
├── index.js              # Host 半区：export function apply() {}（V1–V2 为空实现）
├── client.js             # Client 半区：__ModuleLoader__.load(...)
├── locale/zh.json en.json # 插件详情页 meta（title/description/detail）
├── icon.svg / docs/DETAIL.md / docs/preview.svg
└── .smoke/run.mjs        # 纯 Node 冒烟：折叠决策、行数统计、meta 解析（自举桩，沿用防火墙模式）
```

`package.json` 关键段（V1）：

```jsonc
{
  "name": "dsh-code-lens",
  "type": "module",
  "dsh": {
    "bundle": { "patch": "./cordis.patch.yml" },
    "client": {
      "platform": "web",
      "immediately": true,
      "inject": ["@deepseek-ai/dsh-client-ui-conversation", "@deepseek-ai/dsh-client-locale"]
    }
  }
}
```

`inject` 只声明"fence 槽位所在表面"与 locale 服务（F8；遵守防火墙 3.3 的教训：只挑所有表面都存在的服务）。

### 4.2 注册链路

```js
// client.js（骨架）
window.__ModuleLoader__.load({
  id: 'dsh-code-lens',
  factory(require) {
    const React = require('react');
    return {
      inject: ['slots', 'locale'],
      apply(ctx) {
        ctx.effect(() => ctx.locale.register(NS, { zh, en }), 'code-lens: dictionaries');
        ctx.slots.inject('conversation.chat.markdown.fence', () => ctx.slots.register({
          name: 'conversation.chat.markdown.fence',
          id: 'dsh-code-lens/wrap',        // 新 id = 加一层，不替换官方层
          order: -10,                       // 显式取最小，落在最外层（平局行为未知，见风险表）
          locale: NS,                       // 层组件收到 t（F3/F7）
        }, CodeLensLayer));
      },
    };
  },
});
```

### 4.3 层组件（伪代码）

```jsx
function CodeLensLayer({ lang, code, streaming, meta, t, children }) {
  // 纯决策函数（可冒烟测试）：streaming 永不折叠；math 排除；行数 ≤ 阈值不折叠
  const plan = planLens({ lang, code, streaming, meta, config });
  if (!plan.fold && !plan.meta && !plan.lineNumbers)
    return children;                    // 零侵入态：不产生任何 DOM（核心原则 2）

  // 需要增强时才挂容器；children 原样放进容器，引用不变
  return h('div', { className: 'cl-wrap' + (plan.fold ? ' cl-folded' : '') },
    plan.meta && h('div', { className: 'cl-meta' }, …),
    h('div', { className: 'cl-body' }, children),
    plan.fold && h('button', {
      className: 'cl-toggle', 'aria-expanded': !folded, 'aria-controls': id,
      onClick: () => setFolded(v => !v),
    }, folded ? t('expand', { lines }) : t('collapse')),
    plan.lineNumbers && h('style', null, LINE_NUMBER_CSS), // V2：scoped 于 .cl-linenum
  );
}
```

要点：

- **折叠 = max-height 裁剪，不卸载内容**。文本仍在 DOM 里，浏览器页内查找（Ctrl/Cmd+F）与复制不受影响；展开后 DOM 结构不变，只是解除高度限制。
- **折叠状态是每块本地的 `useState`**，不做全局记忆（V3 再谈偏好）；默认值由 `planLens` 决定，用户展开/收起只是覆盖显示态。
- **流式期间返回 `children` 裸值**，避免包裹容器在代码增长时反复改高度；settled 的那一刻才决定是否折叠。
- 组件内样式用 React `<style>` 元素（卸载即移除，防火墙 V4 同款做法）；所有颜色/圆角/字体走 `--dsw-alias-*` / `--dsw-*` token，类名一律 `cl-` 前缀。
- 防御式取 props：任何字段缺失都退化为裸 `children`（F10：首渲染抛错 = 弃选 = 插件"消失"）。

### 4.4 行号（V2）

在 `.cl-linenum` 包裹类下镜像 F6 的宿主规则（计数器、`.line` 块级化、`::before`、宽度变量由我们按 `code` 行数设置），选择器锚定我们自己类下的后代，不读写宿主 DOM。构建时需验证：流式臂与 shiki settled 臂的行元素都带 `.line`（宿主两臂等价性有测试钉住，CodeBlock.tsx 注释可证），排除 `diff`/`patch`（宿主 diff 行有自己的块级布局，混排行号需单独评估，V2 先不给 diff 开行号）。

### 4.5 locale

- 命名空间 `code-lens`，词典键：`expand`（含 `{lines}`）、`collapse`、`meta.title`、`linenumbers`、`settings.*`（V3）等。
- 注册走 `ctx.effect(() => ctx.locale.register(...), 'code-lens: dictionaries')`，随插件卸载自动注销（F7；不手写 navigator.language 探测——那是防火墙 client 的历史做法，官方机制更对）。

## 5. 风险与对策

| 风险 | 对策 |
|---|---|
| order 平局/嵌套方向理解错误（官方层均为默认 0） | 显式 `order: -10` 落最外层；真机用 DevTools 检查 DOM 嵌套验证（展开态应零 DOM，折叠态包住整块） |
| 槽位渲染崩溃即弃选（F10） | 组件零外部依赖、防御式解构、无 useEffect 副作用；每版真机回归"导航/消息流中不消失" |
| children 误渲染两次或漏渲染 | 代码评审钉死：仅两个 return 分支，且都恰好含一次 `children` |
| `action-card` 等非语言派发键被误折叠 | 前置检查确认 render.tsx 的派发键推导（lang 还是 meta 参与派发）；必要时按 meta/键排除 |
| 通配层包住 math/diff 层导致的视觉叠加 | math 已排除；diff 允许折叠（diff 恰是最需要折叠的长块）；行号 V2 排除 diff |
| DSH 版本兼容（fence 槽位在旧版不存在） | 开工前 `Runtime.getVersion` 定 `engines.dsh`；槽位缺失时 `slots.inject` 静默无效，插件自然不活动，不做主动探测 |
| V3 configForms 契约不明 | 路线 A 失败即落路线 B（Host Config + settings.section，防火墙 V4 全套模式已验证） |

## 6. 兼容性与验收

- `engines.dsh`：开工前置检查后填写（当前安装为 0.4.0-rc.1 系）；不依赖任何 `@deepseek-ai/dsh-*` peer 包（纯 client，无 Host 工具面）。
- **V1 验收**：真实会话中，> 40 行 settled 代码块收拢且可展开/收起；流式块全程不折叠；math 块不受影响；短代码块与安装前 DOM 完全一致（零侵入态）；中英界面文案随宿主语言切换；明暗主题下按钮/渐隐对比度正常；插件开关一次不崩（装载/卸载各一次）。
- **V2 验收**：meta 条正确展示与省略；行号开关即开即用、复制不含行号、diff 块无行号入口；全部新增文案走 locale。
- 发布清单见 PLAN.md 第 5 节。
