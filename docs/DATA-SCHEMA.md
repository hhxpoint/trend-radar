# 数据契约 · `data/raw/<date>.json`

本文件定义采集层与报告层之间的契约。唯一校验入口是 [`scripts/lib/schema.mjs`](../scripts/lib/schema.mjs)，
采集写入前与报告读取后都会执行 `assertPayload()`；不合法直接失败，不产生半成品报告。

## 顶层字段

| 字段 | 类型 | 必填 | 说明 |
| --- | --- | --- | --- |
| `schemaVersion` | `number` | ✅ | 当前为 `1`。破坏性变更时递增 |
| `date` | `string` | ✅ | `YYYY-MM-DD`，按 Asia/Shanghai |
| `source` | `'trending' \| 'search'` | ✅ | 采集通道 |
| `since` | `'daily' \| 'weekly'` | ✅ | Trending 周期；search 模式仅记录 |
| `generatedAt` | `string` | ✅ | ISO 8601 采集时间 |
| `count` | `number` | ✅ | `repos` 长度 |
| `sources` | `Source[]` | ✅ | 每个抓取目标的成败，见下 |
| `repos` | `Repo[]` | ✅ | 仓库列表，见下 |
| `healthUpdatedAt` | `string` | 可选 | `enrich-health.mjs` 写入健康度的时间 |

### `Source`

| 字段 | 类型 | 说明 |
| --- | --- | --- |
| `name` | `string` | Trending URL 或 `search:<查询名>` |
| `ok` | `boolean` | 本次抓取是否成功 |
| `count` | `number` | 该源新增仓库数 |
| `error` | `string \| null` | 失败原因（截断 200 字符） |

### `Repo`

| 字段 | 类型 | 必填 | 说明 |
| --- | --- | --- | --- |
| `fullName` | `string` | ✅ | `owner/repo`，同一文件内唯一 |
| `url` | `string` | ✅ | `http(s)` 链接 |
| `description` | `string` | ✅ | 可为空串 |
| `language` | `string \| null` | ✅ | |
| `stars` | `number >= 0 \| null` | ✅ | |
| `forks` | `number >= 0 \| null` | ✅ | |
| `starsToday` | `number >= 0 \| null` | ✅ | Trending 页的 “stars today”；search 模式为 `null` |
| `createdAt` | `string \| null` | ✅ | ISO 时间 |
| `pushedAt` | `string \| null` | 可选 | ISO 时间 |
| `topics` | `string[]` | 可选 | |
| `health` | `Health` | 可选 | 仅 Top N 由 `enrich-health.mjs` 写入 |

### `Health`

| 字段 | 类型 | 说明 |
| --- | --- | --- |
| `level` | `active \| slowing \| backlog \| flooded \| quiet \| stopped \| unknown` | 判定档位 |
| `mergeLagDays` | `number \| null` | 最近一次合并 PR 距今天数 |
| `pushLagDays` | `number \| null` | 最近一次 push 距今天数 |
| `openPulls` | `number \| null` | 开放 PR 总数（Link 头 last page） |
| `lastMergedAt` | `string \| null` | 最近合并时间 ISO |
| `pushedAt` | `string \| null` | 仓库最近 push ISO |
| `flags` | `string[]` | `stopped` / `slowing` / `backlog` / `flooded` |
| `archived` | `boolean \| null` | 是否归档 |
| `movedTo` | `string \| null` | 仓库被改名/转移后的规范全名 |
| `error` | `string \| null` | API 失败原因；有值时 `level = unknown` |

判定阈值：

| 档位 | 条件 |
| --- | --- |
| `stopped` | 最近合并 > 90 天 |
| `flooded` | 开放 PR ≥ 1000 |
| `backlog` | 开放 PR ≥ 30 且（合并停滞 > 30 天 / 无合并记录） |
| `slowing` | 最近合并 > 45 天 |
| `quiet` | 开放 PR = 0 且无合并记录（不走 PR 流程 / PR 不可见） |
| `active` | 其余有合并记录的仓库 |
| `unknown` | API 失败，信号缺失 |

优先级：`stopped` > `flooded` > `backlog` > `slowing` > `quiet` > `active`。

## 兼容性规则

- **新增可选字段** = 向后兼容，不升 `schemaVersion`；旧脚本忽略即可。
- **删除字段 / 改变语义 / 改变必填性** = 升 `schemaVersion`，并在同一 PR 内更新本文件与校验器。
- 历史 raw 文件不重写；报告层只读取最新一份，并对其执行严格校验。
