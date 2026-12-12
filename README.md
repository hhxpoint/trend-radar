# 趋势雷达 · trend-radar

[![ci](https://github.com/hhxpoint/trend-radar/actions/workflows/ci.yml/badge.svg)](https://github.com/hhxpoint/trend-radar/actions/workflows/ci.yml)

> 每天扫描 GitHub 热榜，记录「什么在火、为什么火」，并把精读所得转化为真实贡献与自己的项目。

## 这是什么

一个持续运行的「开源趋势情报」仓库。它不搬运榜单，而是回答三个问题：

1. **今天什么在火** —— 自动采集 GitHub Trending，按「日增 + 爆发度 + 体量 + 赛道」打分排序
2. **为什么火** —— 用一套可复用的分析框架拆解高 star 仓库（见 [方法论](docs/methodology.md)）
3. **我能做什么** —— 从精读中提炼可借鉴的机制，形成真实 issue/PR 与自建项目

## 每日自动化

每天 08:17（北京时间）由 GitHub Actions 自动执行：

```
采集 Trending（失败自动回退到 Search API）
  → 去重 / 赛道分类 / 热度评分
  → 补维护健康度（Top 12：最近合并 / 开放 PR / 最近推送）
  → 生成 daily/YYYY-MM-DD.md
  → 更新 star 快照，供次日计算真实日增
  → 自动提交回本仓库
```

失败时自动创建/更新 `[radar] daily run failed` issue，避免静默停摆。

## 目录

| 路径 | 内容 |
| --- | --- |
| `daily/` | 每日趋势报告（自动生成） |
| `weekly/` | 每周深度精选与复盘 |
| `projects/` | 单个项目的「精华卡」：机制、亮点、坑、可贡献点 |
| `issues-drafts/` | 真实使用后整理的 issue/PR 草稿（人工核实后提交） |
| `ideas/` | 从精读提炼的产品灵感池 |
| `docs/` | 方法论、[数据契约](docs/DATA-SCHEMA.md)与模板 |
| `scripts/` | 采集、健康度增强与报告脚本（零依赖 Node 20+） |
| `tests/` | `node --test` 单元测试（解析、评分、HTTP、健康度、报告） |
| `data/` | 原始数据与 star 快照 |

## 热度分怎么算

```
热度 = 日增(对数) + 爆发度 + 体量(对数) + 赛道加成 + 描述质量
```

满分 100。日增是趋势的本质，权重最高；赛道命中 AI/LLM 有额外加成，因为这是当前最强的传播势能。详见 [docs/methodology.md](docs/methodology.md)。

## 贡献原则

- **真实优先**：issue/PR 必须来自真实使用，附版本、复现步骤、日志
- **人在环**：自动化只生成草稿，对外提交由人确认
- **少而精**：每周 3–5 个高质量贡献，不做批量刷量

## 本地运行

```bash
npm run fetch            # 抓 Trending（需要能访问 github.com）
npm run fetch:search     # 仅 API 可达时兜底（需 GITHUB_TOKEN）
npm run enrich           # 补维护健康度（需 GITHUB_TOKEN）
npm run report           # 生成日报与快照
npm test                 # 32+ 个单元测试
npm run check            # 全量语法检查
```

零运行时依赖，无需 `npm install`。CI 在 Ubuntu 与 Windows 上跑 Node 20/22 四个组合。

## 质量门禁

- **数据契约**：raw JSON 写入前、报告读取前都过 `assertPayload()`（见 [docs/DATA-SCHEMA.md](docs/DATA-SCHEMA.md)）
- **测试**：`node --test` 覆盖 HTML 解析、评分、HTTP 重试/限流、健康度判定、报告渲染
- **健壮性**：HTTP 429/5xx 退避重试，429 遵循 `Retry-After`；单源失败只降级不中断
- **时效**：超过 3 天的 star 快照不再冒充「昨日基准」
- **可追溯**：`sources` 记录每个采集目标的成败，报告顶部显式提示数据源降级
- **供应链**：Actions 全部按 commit SHA 固定

## License

MIT
