#!/usr/bin/env node
// 读取 data/raw/<date>.json，结合历史快照与上一期榜单，生成：
//   daily/<date>.md              当日趋势报告（含维护健康度）
//   daily/README.md              最近报告索引
//   data/snapshots/<date>.json   当日 star 快照（用于计算真实日增）
//   data/latest.json             最新一次数据，便于外部读取

import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { classify, heatScore, describeHeat } from './lib/scoring.mjs';
import { assertPayload } from './lib/schema.mjs';
import { healthLabel } from './lib/health.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const RAW_DIR = path.join(ROOT, 'data', 'raw');
const SNAP_DIR = path.join(ROOT, 'data', 'snapshots');
const DAILY_DIR = path.join(ROOT, 'daily');

// 超过这个天数的历史快照不再当作“昨日的日增”使用，避免把多日增量冒充日增。
export const MAX_BASELINE_DAYS = 3;

const nowStamp = () =>
  new Intl.DateTimeFormat('sv-SE', {
    timeZone: 'Asia/Shanghai',
    dateStyle: 'short',
    timeStyle: 'short',
  }).format(new Date());

export const fmt = (n) => (n == null ? '—' : n.toLocaleString('en-US'));
export const esc = (s) => String(s ?? '').replace(/\|/g, '\\|').replace(/\n/g, ' ');

const dayGap = (earlier, later) => Math.round((Date.parse(later) - Date.parse(earlier)) / 864e5);

async function readJson(file, fallback = null) {
  try {
    return JSON.parse(await fs.readFile(file, 'utf8'));
  } catch {
    return fallback;
  }
}

async function listFiles(dir, ext) {
  try {
    return (await fs.readdir(dir)).filter((f) => f.endsWith(ext)).sort();
  } catch {
    return [];
  }
}

export function medianOf(values) {
  const vals = values.filter((v) => v != null && Number.isFinite(v)).sort((a, b) => a - b);
  if (!vals.length) return null;
  const mid = Math.floor(vals.length / 2);
  return vals.length % 2 === 1 ? vals[mid] : Math.round((vals[mid - 1] + vals[mid]) / 2);
}

export function enrich(repos, snapStars = null, now = Date.now()) {
  return repos
    .map((r) => {
      const prev = snapStars?.[r.fullName] ?? null;
      const delta = r.stars != null && typeof prev === 'number' ? r.stars - prev : null;
      const starsToday = r.starsToday ?? (delta != null && delta >= 0 ? delta : null);
      const ageDays = r.createdAt
        ? Math.max(1, Math.floor((now - Date.parse(r.createdAt)) / 864e5))
        : null;
      const avgStarsPerDay =
        r.stars != null && ageDays != null ? Math.round(r.stars / ageDays) : null;
      const enriched = {
        ...r, starsToday, deltaFromSnapshot: delta, ageDays, avgStarsPerDay,
        tracks: classify(r),
      };
      return { ...enriched, heat: heatScore(enriched) };
    })
    .sort(
      (a, b) =>
        b.heat - a.heat ||
        (b.starsToday ?? b.avgStarsPerDay ?? 0) - (a.starsToday ?? a.avgStarsPerDay ?? 0),
    );
}

export function dailyCell(r) {
  if (r.starsToday != null) return `+${fmt(r.starsToday)}`;
  if (r.avgStarsPerDay != null) return `~${fmt(r.avgStarsPerDay)}`;
  return '—';
}

export function table(rows, { withRank = true } = {}) {
  const head = [
    ...(withRank ? ['#'] : []),
    '仓库', '语言', '日增', '总⭐', '热度', '赛道', '一句话',
  ];
  const sep = head.map(() => '---');
  const lines = [`| ${head.join(' | ')} |`, `| ${sep.join(' | ')} |`];
  rows.forEach((r, i) => {
    const name = `[${r.fullName}](${r.url})`;
    const cells = [
      ...(withRank ? [String(i + 1)] : []),
      name,
      r.language || '—',
      dailyCell(r),
      fmt(r.stars),
      `${r.heat} · ${describeHeat(r.heat)}`,
      r.tracks.slice(0, 2).join(', '),
      esc((r.description || '').slice(0, 80)),
    ];
    lines.push(`| ${cells.join(' | ')} |`);
  });
  return lines.join('\n');
}

export function languageDistribution(repos) {
  const map = new Map();
  for (const r of repos) map.set(r.language || '未知', (map.get(r.language || '未知') || 0) + 1);
  return [...map.entries()].sort((a, b) => b[1] - a[1]);
}

export function trackGroups(repos) {
  const groups = new Map();
  for (const r of repos) {
    const primary = r.tracks[0] || 'other';
    if (!groups.has(primary)) groups.set(primary, []);
    groups.get(primary).push(r);
  }
  return [...groups.entries()]
    .map(([t, list]) => [t, list.sort((a, b) => b.heat - a.heat).slice(0, 3)])
    .sort((a, b) => b[1][0].heat - a[1][0].heat || b[1].length - a[1].length);
}

export function healthTable(repos) {
  const head = ['仓库', '最近合并', '开放 PR', '最近推送', '判定'];
  const lines = [`| ${head.join(' | ')} |`, `| ${head.map(() => '---').join(' | ')} |`];
  for (const r of repos) {
    const h = r.health;
    const cells = [
      `[${r.fullName}](${r.url})`,
      h.mergeLagDays != null ? `${h.mergeLagDays} 天前` : h.archived ? '已归档' : '未知',
      h.openPulls != null ? fmt(h.openPulls) : '—',
      h.pushLagDays != null ? `${h.pushLagDays} 天前` : '—',
      healthLabel(h),
    ];
    lines.push(`| ${cells.join(' | ')} |`);
  }
  return lines.join('\n');
}

async function pickRaw(requested) {
  const files = await listFiles(RAW_DIR, '.json');
  if (!files.length) throw new Error('data/raw 下没有数据，请先运行 fetch-trending.mjs');
  if (requested) {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(requested)) throw new Error(`invalid date: ${requested}`);
    if (!files.includes(`${requested}.json`)) throw new Error(`no raw snapshot for ${requested}`);
    return requested;
  }
  return files.at(-1).replace(/\.json$/, '');
}

async function previousSnapshot(date) {
  const files = (await listFiles(SNAP_DIR, '.json')).filter((f) => f.replace(/\.json$/, '') < date);
  if (!files.length) return { stars: null, ageDays: null, stale: false };
  const latest = files.at(-1).replace(/\.json$/, '');
  const ageDays = dayGap(latest, date);
  if (ageDays > MAX_BASELINE_DAYS) return { stars: null, ageDays, stale: true };
  const data = await readJson(path.join(SNAP_DIR, `${latest}.json`));
  return { stars: data?.stars ?? null, ageDays, stale: false };
}

async function previousTrendingSet(date) {
  const files = await listFiles(RAW_DIR, '.json');
  const prev = files
    .filter((f) => f.replace(/\.json$/, '') < date)
    .at(-1);
  if (!prev) return { set: null, ageDays: null, stale: false };
  const prevDate = prev.replace(/\.json$/, '');
  const ageDays = dayGap(prevDate, date);
  if (ageDays > MAX_BASELINE_DAYS) return { set: null, ageDays, stale: true };
  const data = await readJson(path.join(RAW_DIR, prev));
  return {
    set: new Set((data?.repos || []).map((r) => r.fullName)),
    ageDays,
    stale: false,
  };
}

export async function main(argv = process.argv.slice(2)) {
  const dateArg = argv.find((a) => a.startsWith('--date='))?.slice('--date='.length)
    ?? process.env.RADAR_DATE
    ?? null;
  const date = await pickRaw(dateArg);
  const rawPath = path.join(RAW_DIR, `${date}.json`);
  const raw = await readJson(rawPath);
  assertPayload(raw, path.relative(ROOT, rawPath));

  const prevSnap = await previousSnapshot(date);
  const prevSet = await previousTrendingSet(date);

  const repos = enrich(raw.repos || [], prevSnap.stars);
  if (!repos.length) throw new Error('数据为空');

  const medianDaily = medianOf(repos.map((r) => r.starsToday))
    ?? medianOf(repos.map((r) => r.avgStarsPerDay));

  const isFirstSnapshot = prevSnap.stars == null;
  const newcomers = prevSet.set ? repos.filter((r) => !prevSet.set.has(r.fullName) && r.heat >= 45) : [];
  const risingStars = repos.filter((r) => r.ageDays != null && r.ageDays <= 7 && r.heat >= 40);
  const healthCovered = repos.filter((r) => r.health && r.health.level && r.health.level !== 'unknown');
  const healthStopped = healthCovered.filter((r) => r.health.level === 'stopped').length;
  const healthBacklog = healthCovered.filter((r) => r.health.level === 'backlog').length;
  const healthFlooded = healthCovered.filter((r) => r.health.level === 'flooded').length;
  const healthQuiet = healthCovered.filter((r) => r.health.level === 'quiet').length;

  await fs.mkdir(DAILY_DIR, { recursive: true });
  await fs.mkdir(SNAP_DIR, { recursive: true });

  const top = repos.slice(0, 20);
  const lines = [];

  lines.push(`# ${date} · 趋势雷达`, '');
  lines.push(
    `> 来源：${raw.source === 'trending' ? `GitHub Trending（${raw.since}）` : 'GitHub Search API'} · ` +
      `采集：${nowStamp()} (Asia/Shanghai)`,
  );
  const meta = [
    `共 ${repos.length} 个仓库`,
    medianDaily != null ? `中位日增 ${fmt(medianDaily)} ⭐` : null,
    isFirstSnapshot
      ? prevSnap.stale
        ? `基准快照已过期（${prevSnap.ageDays} 天前），日增按 — 处理`
        : '首次快照（暂无日增对比）'
      : null,
  ].filter(Boolean).join(' · ');
  lines.push(`> ${meta}`);

  const degraded = (raw.sources || []).filter((s) => s.ok === false);
  if (degraded.length) {
    lines.push(`> ⚠️ 数据源降级：${degraded.map((s) => `${s.name}（${s.error}）`).join('；')}`);
  }
  lines.push('');

  lines.push('## 今日概览', '');
  lines.push('| 指标 | 值 |', '| --- | --- |');
  lines.push(`| 仓库数 | ${repos.length} |`);
  lines.push(`| 中位日增 | ${medianDaily != null ? fmt(medianDaily) : '—'} |`);
  lines.push(`| 新上榜 | ${newcomers.length} |`);
  lines.push(`| 7 天内新星 | ${risingStars.length} |`);
  if (healthCovered.length) {
    const alerts = [
      healthStopped ? `停摆 ${healthStopped}` : null,
      healthBacklog ? `积压 ${healthBacklog}` : null,
      healthFlooded ? `淹没 ${healthFlooded}` : null,
      healthQuiet ? `无 PR ${healthQuiet}` : null,
    ].filter(Boolean).join(' · ');
    lines.push(`| 维护告警 | 覆盖 ${healthCovered.length}${alerts ? ` · ${alerts}` : ' · 无异常'} |`);
  }
  const langDist = languageDistribution(repos)
    .slice(0, 5)
    .map(([l, n]) => `${l} ${n}`)
    .join(' · ');
  lines.push(`| 语言分布 Top5 | ${langDist || '—'} |`);
  lines.push('');

  lines.push('## 热榜 Top 20', '');
  lines.push(table(top));
  lines.push('');

  if (healthCovered.length) {
    lines.push(`## 维护健康度（Top ${healthCovered.length}）`, '');
    lines.push('> star 衡量过去，健康度衡量未来：最近一次合并 PR 距今、开放 PR 积压、最近推送时间。');
    lines.push('> 「停摆 / 积压」的仓库即使很热，也不适合作为首个贡献目标。');
    lines.push('');
    lines.push(healthTable(healthCovered));
    lines.push('');
  }

  if (newcomers.length) {
    lines.push('## 新上榜 🔥', '');
    lines.push(table(newcomers.slice(0, 10), { withRank: false }));
    lines.push('');
  }

  if (risingStars.length) {
    lines.push('## 7 天内新星 🚀', '');
    lines.push('> 创建不超过 7 天就冲上榜的仓库，往往代表最新的方向。');
    lines.push('');
    lines.push(table(risingStars.slice(0, 10), { withRank: false }));
    lines.push('');
  }

  lines.push('## 按赛道', '');
  for (const [track, list] of trackGroups(repos)) {
    lines.push(`### ${track}`, '');
    lines.push(table(list, { withRank: false }), '');
  }

  lines.push('## 今日观察', '');
  lines.push('> 这一栏留给精读后的判断：为什么火、机制亮点、可借鉴点、我能贡献什么。');
  lines.push('> 深度分析落在 `projects/<owner>__<repo>.md`，每周汇总在 `weekly/`。', '');

  lines.push('---', '');
  lines.push('<sub>由 trend-radar 自动生成 · 评分方法见 `docs/methodology.md`</sub>');

  const reportPath = path.join(DAILY_DIR, `${date}.md`);
  await fs.writeFile(reportPath, `${lines.join('\n')}\n`, 'utf8');

  const stars = {};
  for (const r of repos) {
    if (typeof r.stars === 'number') stars[r.fullName] = r.stars;
  }
  await fs.writeFile(
    path.join(SNAP_DIR, `${date}.json`),
    `${JSON.stringify({ date, stars }, null, 2)}\n`,
    'utf8',
  );
  await fs.writeFile(
    path.join(ROOT, 'data', 'latest.json'),
    `${JSON.stringify(raw, null, 2)}\n`,
    'utf8',
  );

  const allDaily = (await listFiles(DAILY_DIR, '.md')).filter((f) => f !== 'README.md').sort().reverse();
  const idx = [
    '# 每日趋势雷达',
    '',
    `共 ${allDaily.length} 期。最新在上。`,
    '',
    ...allDaily.slice(0, 60).map((f) => {
      const d = f.replace(/\.md$/, '');
      return `- [${d}](./${f})`;
    }),
    '',
  ];
  await fs.writeFile(path.join(DAILY_DIR, 'README.md'), idx.join('\n'), 'utf8');

  console.log(
    `[ok] report -> ${path.relative(ROOT, reportPath)} ` +
      `(${repos.length} repos, top heat ${repos[0].heat}, health ${healthCovered.length})`,
  );
}

const invokedDirectly = process.argv[1] && pathToFileURL(process.argv[1]).href === import.meta.url;
if (invokedDirectly) {
  main().catch((err) => {
    console.error(`[error] ${err.message}`);
    process.exit(1);
  });
}
