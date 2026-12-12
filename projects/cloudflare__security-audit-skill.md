# cloudflare/security-audit-skill

> 精华卡。数据来自 2026-12-13 趋势雷达与仓库 README/文件树；**未在本地实际运行**（见文末复现记录），结论均标注依据。

- **一句话定位**：把「安全审计专家」编码成一个 coding-agent 可安装、可评测、可接入 CI 的 skill
- **总 star / 日增**：86,054 / +1,418（2026-12-13）
- **语言 / License**：JavaScript / MIT
- **创建时间**：2026-06-18（约半年冲到 86k，增速罕见）
- **链接**：https://github.com/cloudflare/security-audit-skill
- **精读日期**：2026-12-13

## 它替谁省了什么

替「想给代码库做安全审计、但请不起安全团队 / 不想上 SAST 商业方案」的团队，把一次审计的成本从「人天 + 数万元」压到「1–2.5 小时 + $17–51」。
受众是**会用 coding agent 的开发者**，天花板很高，因为这是 2026 年增长最快的开发者群体。

## 核心机制（读 README + tree 后）

它不是「一个扫描器」，而是**一套可被 agent 执行的审计方法论 + 脚本 + 评测集**：

1. `SKILL.md` 是入口，agent 读它，按请求自动选择工作流
2. 三条工作流共享同一套「reviewer 规则 + finding 契约 + 仓库威胁模型」：
   - **unit review（默认全库）**：每个文件单元一个并行只读 reviewer → 每个 finding 二次独立复核 → 跨单元 pass → `advise.cjs` 列出的依赖/生命周期/入口/历史/变体/调用链 pass
   - **diff review（CI 单变更）**：只读一个变更，靠 `baseline.json` 去重——已审计过的缺陷不重复报、也绝不因它阻塞合入
   - **六阶段审计（深挖）**：父 agent 编排隔离的 hunters / critics / verifiers，在沙箱里复现
3. 产物全部**机器可读**：`FINAL-REPORT.md`、`findings.json`、SARIF、`baseline.json`、`coverage-ledger.json`

关键设计（这是它区别于「让 AI 随便看看」的地方）：
- **默认不执行代码**：findings 被明确定义为「强线索而非证明」，避免把误报当漏洞
- **敏感动作先征询**：向 advisory 数据库发送包名、拉取依赖源码前都要先问
- **隐私边界清晰**：代码只发给用户自己的模型提供商
- **成本透明**：README 直接给出时长和费用区间

## 为什么是现在

- 2026 年的 harness（OpenCode / Claude Code / Codex / OMP）普遍支持 **sub-agent 编排 + 沙箱**，才让「多阶段、多 agent 的审计流水线」跑得起来
- 安全审计是**天然适合 LLM** 的任务：模式多、重复性高、以大量阅读为主、结果可结构化
- Cloudflare 已在内部把它长成 fleet-wide 的漏洞挖掘 harness，这个 skill 是开源的「单仓起点」——**品牌背书 + 真实生产验证**是它破圈的关键

## 3 个可借鉴点

1. **skill 的三件套 = 方法论 + 脚本 + 评测集**。只写 SKILL.md 是「提示词」，加上 `bench/` 才是「可信产品」——评测集是信任来源。
2. **输出必须机器可读且可差分**。SARIF + baseline 让它能进 CI、能被反复运行而不制造噪音，这是「工具」和「玩具」的分水岭。
3. **把不确定性写进产品**。承认「两轮结果不同、建议重要代码跑两次合并」「findings 需人工验证」——诚实反而建立信任。

## 已知坑 / 局限

（README 自述，非我实测）
- 成本不低：全库审计 $17–51/次，预算敏感团队会犹豫
- 不可复现：两次运行发现的缺陷不同，对「可审计」要求高的场景是缺口
- 依赖 harness 的 sub-agent 能力，弱 harness 上体验打折
- 默认不执行代码 → 纯运行时才暴露的漏洞会漏

## 为什么能火（10 维评分卡）

| 维度 | 打分 | 理由 |
| --- | --- | --- |
| 受众规模 | 2/2 | 所有关心代码安全的 agent 用户 |
| 上手摩擦 | 2/2 | 复制到 skills 目录即可，一句自然语言触发 |
| 时机红利 | 2/2 | AI 安全 + agent skill 双热点 |
| 生态位 | 2/2 | 可组合进任何 harness，成为审计「积木」 |
| 分发能力 | 2/2 | Cloudflare 品牌 + 官方博客 + 生产背书 |
| 视觉与命名 | 1/2 | 命名朴素但清晰 |
| 单点清晰 | 2/2 | 「让 agent 当安全审计员」，一句话说清 |
| 维护活跃 | 2/2 | CI、bench、持续 push（2026-12-09） |
| 文档示例 | 2/2 | 安装/工作流/成本/局限都写透 |
| 替代品对比 | 1/2 | 隐含对比 SAST，但未显式列差异 |
| **合计** | **18/20** | |

## 已提交的贡献（真实）

这次不是「候选」，是本地 clone + 真实运行 + 复现 + 修复 + 提交：

- [x] issue [#199](https://github.com/cloudflare/security-audit-skill/issues/199)：Windows 上 `--fetch-sources` 无法解包 tar 类归档（GNU tar 把盘符当远程主机）
- [x] PR [#200](https://github.com/cloudflare/security-audit-skill/pull/200)：改用 `cwd` + 相对路径调 tar；Windows 本地 deps 套件 15/15 通过

真实运行发现（比 README 更有信息量）：

- Windows 上 `diff-review` + `unit-review` 测试 **216 通过 / 14 失败**，`deps` 套件 14/15——这正是上游 `tests.yml` 跳过 Windows 的原因
- `delegate/run-agents.cjs:262` 硬编码 `/bin/sh`，Windows 上 `--harness command` 直接 `ENOENT`（`status=null`）——另一个未修的真实 bug
- 上游维护已停摆：42 天 0 合并、95 个 PR 积压；社区 hard-fork 到 XuanJian 并在用 absorption ledger 吸收

## 复现记录

```
状态：已在本地真实运行（Windows 10.0.26300, Node v20.18.0, GNU tar 1.34）
- deps 套件（修复前）：14/15，失败项 = a .gem archive is unpacked from its inner data.tar.gz
- deps 套件（修复后）：15/15
- diff-review + unit-review：216 pass / 14 fail（POSIX 路径假设，未修）
- run-agents --harness command：/bin/sh ENOENT（未修，见 issue 候选）
产物：issues-drafts/cloudflare__security-audit-skill.md
```

