#!/usr/bin/env node
// 读取 data/raw/<date>.json，结合历史快照与昨日榜单，生成：
//   daily/<date>.md          当日趋势报告
//   daily/README.md          最近报告索引
//   data/snapshots/<date>.json  当日 star 快照（用于计算真实日增）
//   data/latest.json         最新一次数据，便于外部读取

import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { classify, heatScore, describeHeat } from './lib/scoring.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const RAW_DIR = path.join(ROOT, 'data', 'raw');
const SNAP_DIR = path.join(ROOT, 'data', 'snapshots');
const DAILY_DIR = path.join(ROOT, 'daily');

const nowStamp = () =>
  new Intl.DateTimeFormat('sv-SE', {
    timeZone: 'Asia/Shanghai',
    dateStyle: 'short',
    timeStyle: 'short',
  }).format(new Date());

const fmt = (n) => (n == null ? '—' : n.toLocaleString('en-US'));
const esc = (s) => String(s ?? '').replace(/\|/g, '\\|').replace(/\n/g, ' ');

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

// 找当前 raw 文件：优先“最新日期的 raw”
async function pickRaw() {
  const files = await listFiles(RAW_DIR, '.json');
  if (!files.length) throw new Error('data/raw 下没有数据，请先运行 fetch-trending.mjs');
  const latest = files.at(-1);
  return { file: path.join(RAW_DIR, latest), date: latest.replace(/\.json$/, '') };
}

async function previousSnapshot(date) {
  const files = (await listFiles(SNAP_DIR, '.json')).filter((f) => f.replace(/\.json$/, '') < date);
  if (!files.length) return null;
  return readJson(path.join(SNAP_DIR, files.at(-1)));
}

async function previousTrendingSet(date) {
  const files = await listFiles(RAW_DIR, '.json');
  const prev = files.filter((f) => f.replace(/\.json$/, '') < date).at(-1);
  if (!prev) return null;
  const data = await readJson(path.join(RAW_DIR, prev));
  return new Set((data?.repos || []).map((r) => r.fullName));
}

function enrich(repos, prevSnap) {
  const snapStars = prevSnap?.stars || {};
  return repos
    .map((r) => {
      const prev = snapStars[r.fullName];
      const delta = r.stars != null && prev != null ? r.stars - prev : null;
      const starsToday = r.starsToday ?? (delta != null && delta >= 0 ? delta : null);
      const ageDays = r.createdAt
        ? Math.max(1, Math.floor((Date.now() - Date.parse(r.createdAt)) / 864e5))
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

function dailyCell(r) {
  if (r.starsToday != null) return `+${fmt(r.starsToday)}`;
  if (r.avgStarsPerDay != null) return `~${fmt(r.avgStarsPerDay)}`;
  return '—';
}

function table(rows, { withRank = true } = {}) {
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

function languageDistribution(repos) {
  const map = new Map();
  for (const r of repos) map.set(r.language || '未知', (map.get(r.language || '未知') || 0) + 1);
  return [...map.entries()].sort((a, b) => b[1] - a[1]);
}

function trackGroups(repos) {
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

async function main() {
  const { date } = await pickRaw();
  const raw = await readJson(path.join(RAW_DIR, `${date}.json`));
  const prevSnap = await previousSnapshot(date);
  const prevSet = await previousTrendingSet(date);

  let repos = enrich(raw.repos || [], prevSnap);
  if (!repos.length) throw new Error('数据为空');

  const medianDaily = (() => {
    const pick = (k) =>
      repos.map((r) => r[k]).filter((v) => v != null).sort((a, b) => a - b);
    let vals = pick('starsToday');
    if (!vals.length) vals = pick('avgStarsPerDay');
    if (!vals.length) return null;
    return vals[Math.floor(vals.length / 2)];
  })();

  const isFirstSnapshot = !prevSnap;
  const newcomers = prevSet
    ? repos.filter((r) => !prevSet.has(r.fullName) && r.heat >= 45)
    : [];
  const risingStars = repos.filter((r) => r.ageDays != null && r.ageDays <= 7 && r.heat >= 40);

  await fs.mkdir(DAILY_DIR, { recursive: true });
  await fs.mkdir(SNAP_DIR, { recursive: true });

  const top = repos.slice(0, 20);
  const lines = [];

  lines.push(`# ${date} · 趋势雷达`, '');
  lines.push(
    `> 来源：${raw.source === 'trending' ? `GitHub Trending（${raw.since}）` : 'GitHub Search API'} · ` +
      `采集：${nowStamp()} (Asia/Shanghai)`,
    `> 共 ${repos.length} 个仓库` +
      (medianDaily != null ? ` · 中位日增 ${fmt(medianDaily)} ⭐` : '') +
      (isFirstSnapshot ? ' · 首次快照（暂无日增对比）' : ''),
    '',
  );

  lines.push('## 今日概览', '');
  lines.push('| 指标 | 值 |', '| --- | --- |');
  lines.push(`| 仓库数 | ${repos.length} |`);
  lines.push(`| 中位日增 | ${medianDaily != null ? fmt(medianDaily) : '—'} |`);
  lines.push(`| 新上榜 | ${newcomers.length} |`);
  lines.push(`| 7 天内新星 | ${risingStars.length} |`);
  const langDist = languageDistribution(repos)
    .slice(0, 5)
    .map(([l, n]) => `${l} ${n}`)
    .join(' · ');
  lines.push(`| 语言分布 Top5 | ${langDist || '—'} |`);
  lines.push('');

  lines.push('## 热榜 Top 20', '');
  lines.push(table(top));
  lines.push('');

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
  await fs.writeFile(reportPath, lines.join('\n') + '\n', 'utf8');

  // 快照：供后续计算真实日增
  const snapshot = {
    date,
    stars: Object.fromEntries(repos.map((r) => [r.fullName, r.stars])),
  };
  await fs.writeFile(path.join(SNAP_DIR, `${date}.json`), JSON.stringify(snapshot, null, 2) + '\n', 'utf8');
  await fs.writeFile(path.join(ROOT, 'data', 'latest.json'), JSON.stringify(raw, null, 2) + '\n', 'utf8');

  // 索引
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

  console.log(`[ok] report -> ${path.relative(ROOT, reportPath)} (${repos.length} repos, top heat ${repos[0].heat})`);
}

main().catch((err) => {
  console.error(`[error] ${err.message}`);
  process.exit(1);
});
