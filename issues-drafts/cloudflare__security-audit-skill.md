---
repo: cloudflare/security-audit-skill
type: bug
title: --fetch-sources cannot unpack tar archives on Windows (GNU tar drive-letter)
status: submitted
issue-url: https://github.com/cloudflare/security-audit-skill/issues/199
pr-url: https://github.com/cloudflare/security-audit-skill/pull/200
created: 2026-12-13
---

# 提交记录

## 环境（真实运行）

- OS：Windows 10.0.26300 x64
- Node：v20.18.0
- tar：GNU tar 1.34（Git for Windows，`C:\Program Files\Git\usr\bin\tar.exe`）
- 仓库：`main` @ `b76cf16`

## 复现（真实输出）

```js
spawnSync("tar", ["-cf", path.join(work, "rack.gem"), "-C", work, "data.tar.gz"])
```

实际输出：

```
tar: Cannot connect to D: resolve failed
status 128
```

GNU tar 把 `D:` 盘符当成远程主机。`fetchSources()` 里所有 `kind: "tar"` / `"tgz"` 解包都受影响（RubyGems `.gem`、Hex、Pub）。

旁证：`node --test skills/security-audit/deps/*.test.cjs` 在 Windows 上 14/15 通过，唯一失败的就是 `.gem` 解包用例；上游 `tests.yml` 本身也把这组测试在 Windows 上跳过了。

## 修复

`fetchSources()` 与测试 fixture 都改成「`cwd` + 相对路径」调 tar，参数不再含盘符。POSIX 行为等价。

## 验证

| 范围 | 结果 |
| --- | --- |
| Windows 本地 deps 套件 | 15/15 pass |
| 上游 CI | PR 停在 `action_required`（首次贡献者需维护者批准；维护者已停摆） |

## 结果

- Issue [#199](https://github.com/cloudflare/security-audit-skill/issues/199)（OPEN）
- PR [#200](https://github.com/cloudflare/security-audit-skill/pull/200)（OPEN, MERGEABLE）

## 备注

- 与 #185（lockfile version 路径穿越）相互独立：本修复只改 tar 的调用方式，不改目标路径构造。
- 上游现状：42 天 0 合并、95 个 open PR 积压；社区已 hard-fork 到 [XuanJian](https://github.com/tanbopiao/xuanjian)，其 absorption ledger 欢迎吸收上游 PR。
