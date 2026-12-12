# mksglu/context-mode

> 精华卡。数据来自 2026-12-13 趋势雷达与仓库 README/文件树；**未在本地实际运行**（见文末复现记录），结论均标注依据。

- **一句话定位**：一个本地插件，把工具输出挡在 coding agent 的上下文窗口之外，用 SQLite 索引按需取回，中位省 99.4% 的上下文字节
- **总 star / 日增**：37,623 / +1,273（2026-12-13）；37K star、1.1M npm 下载
- **语言 / License**：JavaScript / ELv2（源码可见，非 OSI 开源）
- **创建时间**：2026-02-23（10 个月 37k）
- **链接**：https://github.com/mksglu/context-mode
- **精读日期**：2026-12-13

## 它替谁省了什么

替**每一个用 coding agent 的开发者**省两样东西：token 成本、以及「上下文被工具输出撑爆导致 agent 变笨/提前压缩」的痛。
这是 2026 年 agent 用户的第一痛点——受众几乎是全部 agent 用户。

## 核心机制（读 README + tree 后）

- agent 读文件、跑命令、抓网页的结果**不再直接进上下文**，而是在本地 sandbox 执行后，全文存进 `~/.context-mode/context.db`（每项目一个 SQLite）
- 用 **SQLite FTS5 全文检索**，agent 只取它需要的那一段
- **Code Mode**：agent 不读数据，而是写一小段脚本，只有脚本的打印结果回到上下文
- 以 **hooks + MCP** 形式接入，暴露 9 个 MCP tools
- 效果（README bench，2026-11-01）：36 行 ≥10KB 的输出，中位省 **99.4%** 字节；一次完整调试会话 281KB → 3.2KB（约 70K → 817 tokens）
- 隐私：**零遥测**，全本地，装完可离线用

## 为什么是现在

- LLM 上下文仍是稀缺资源，「省上下文」是所有 agent 的共性瓶颈，且**效果可量化**（99%），极具传播力
- 2026 年 agent 生态进入「插件市场」阶段：Claude Code / Codex / Gemini CLI / Qwen / OpenCode / Copilot CLI / Kiro / VS Code… 一次接入 11 个 harness = 11 倍分发
- 作者用 **HN 首发**（「MCP server 降低 Claude Code 上下文消耗 98%」上首页，570+ 分）完成冷启动，再用「Trending 监控机器人记录上榜 14 天」持续造势

## 3 个可借鉴点

1. **多平台插件市场分发 = 2026 的 App Store 时刻**。把同一个能力做成 11 个 harness 的插件，是最高杠杆的增长策略。
2. **README 用可量化的收益替代功能清单**。「281KB → 3.2KB」「99.4%」「70K → 817 tokens」比任何形容词都有说服力。
3. **开源核心 + 托管服务**的商业化：插件免费本地，Gateway 托管版收费——用免费换分发，用云服务变现。

## 已知坑 / 局限

- **非 OSI 开源（ELv2）**：可源码可见，但对「完全开源」有要求的团队是障碍
- **Windows 依赖 Git Bash**：shell 工具跑在 Git Bash，Windows 原生体验有摩擦
- 需要 Node 24.15+，版本门槛偏高
- 「99.4%」是特定 bench 条件（10KB+ 的 36 行），不代表所有场景

## 为什么能火（10 维评分卡）

| 维度 | 打分 | 理由 |
| --- | --- | --- |
| 受众规模 | 2/2 | 所有 agent 用户 |
| 上手摩擦 | 2/2 | 各 harness 一条命令安装 |
| 时机红利 | 2/2 | 上下文压缩 + agent 插件市场双热点 |
| 生态位 | 2/2 | 基础设施级「积木」，所有 agent 都用得上 |
| 分发能力 | 2/2 | HN 首页 + Trending 14 天 + 11 平台 |
| 视觉与命名 | 2/2 | 名字直白、hero 图清晰、bench 数据前置 |
| 单点清晰 | 2/2 | 「省上下文」，一句说清 |
| 维护活跃 | 2/2 | 每日重绘 star/npm 图表、持续 push |
| 文档示例 | 2/2 | 11 个 harness 各自的安装/更新/卸载 |
| 替代品对比 | 1/2 | 有 bench 但未显式对比竞品 |
| **合计** | **19/20** | |

## 我能贡献什么（候选，未提交）

诚实说明：以下是**读代码/文档后发现的可能改进点**，需先在本地真实运行复现后才能立项。

- [ ] issue：Windows 原生（非 Git Bash）支持现状确认，附复现环境
- [ ] docs：为某个尚未收录的 harness（如新出的 agent）补接入指南
- [ ] PR：SQLite 索引在大仓库下的体积/查询延迟优化（需先 profile）

## 复现记录

```
状态：未本地运行
原因：当前环境无法直连 github.com 拉取仓库（仅 api.github.com 可达）
依据：仓库 README、文件树（.claude-plugin / .codex-plugin / .agents/plugins 多平台插件结构）、
      2026-12-13 Trending 数据（+1,273，总 37,623）
下一步：网络可用时 npm i -g context-mode，在 Claude Code / OpenCode 上实跑一次，
        记录真实 token 节省与 Windows 兼容性问题，再决定 issue/PR。
```
