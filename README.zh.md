<div align="center">
  <h1>dsh-plugin</h1>
  <p><b>DeepSeek Harness 插件集合 —— 每个插件一个子目录，独立版本、独立发布</b></p>
  <p>🌏 <a href="./README.md"><b>English</b></a> · 中文</p>
</div>

---

## 插件一览

| 插件 | 简介 | 状态 |
|---|---|---|
| [dsh-secret-firewall](./dsh-secret-firewall/) | 密钥防火墙：遮蔽工具结果与步进消息中的密钥令牌，读取敏感文件前先确认；自带设置页 | [![npm](https://img.shields.io/npm/v/dsh-secret-firewall)](https://www.npmjs.com/package/dsh-secret-firewall) · 市场已收录 |
| [dsh-code-lens](./dsh-code-lens/) | 代码镜头：折叠会话中的超长代码块、展示 fence meta、按需行号；纯客户端，宿主代码渲染保持原样 | [![npm](https://img.shields.io/npm/v/dsh-code-lens)](https://www.npmjs.com/package/dsh-code-lens) · 市场已收录 |
| [dsh-agent-skill-hub](./dsh-agent-skill-hub/) | 技能枢纽：聚合各 Coding Agent 的全局技能目录与工作区项目技能，提供两个只读 Agent 工具、右侧栏面板与可选的技能目录注册 | [![npm](https://img.shields.io/npm/v/dsh-agent-skill-hub)](https://www.npmjs.com/package/dsh-agent-skill-hub) · 市场收录中(PR 已提交) |

## 目录结构

```
dsh-plugin/
├── dsh-secret-firewall/   # 密钥防火墙（插件本体 + 仓库版 README + 冒烟测试）
├── dsh-code-lens/         # 代码镜头（插件本体 + 设计文档 + 冒烟测试）
├── dsh-agent-skill-hub/         # 技能枢纽（Agent 工具 + 面板 + 目录注册 + 冒烟测试）
└── .github/workflows/     # CI：两个插件的语法检查、清单校验、冒烟测试
```

每个插件子目录自带完整的插件清单（`package.json` 的 `dsh.bundle` / `dsh.client`）、图标、双语 locale 与文档；插件市场收录条目直接指向对应子目录。

## 开发

```sh
node dsh-secret-firewall/.smoke/run.mjs   # 密钥防火墙冒烟（22 项断言）
node dsh-code-lens/.smoke/run.mjs         # 代码镜头冒烟
node dsh-agent-skill-hub/.smoke/run.mjs         # 技能枢纽冒烟（45 项断言）
```

冒烟测试自举所需桩包（gitignore），纯 Node 可跑，无需安装 DSH。

## 许可证

[MIT](./LICENSE)

<div align="right">

[![](https://img.shields.io/badge/powered_by-dsh-4D6BFE?style=flat-square&logo=deepseek&logoColor=white)](https://github.com/deepseek-ai/deepseek-harness)

</div>
