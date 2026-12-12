# 趋势雷达 · trend-radar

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
  → 生成 daily/YYYY-MM-DD.md
  → 更新 star 快照，供次日计算真实日增
  → 自动提交回本仓库
```

## 目录

| 路径 | 内容 |
| --- | --- |
| `daily/` | 每日趋势报告（自动生成） |
| `weekly/` | 每周深度精选与复盘 |
| `projects/` | 单个项目的「精华卡」：机制、亮点、坑、可贡献点 |
| `issues-drafts/` | 真实使用后整理的 issue/PR 草稿（人工核实后提交） |
| `ideas/` | 从精读提炼的产品灵感池 |
| `docs/` | 方法论与模板 |
| `scripts/` | 采集与报告脚本（零依赖 Node 20+） |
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
# 抓榜（需要能访问 github.com）
SOURCE=trending node scripts/fetch-trending.mjs

# 仅 API 可达时（如受限网络）
GITHUB_TOKEN=$(gh auth token) SOURCE=search node scripts/fetch-trending.mjs

node scripts/generate-report.mjs
```

## License

MIT
