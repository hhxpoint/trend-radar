#!/usr/bin/env node
// 采集当日热点仓库。
//   --source=trending  抓 github.com/trending（含“今日 +star”，需能访问网页）
//   --source=search    用 GitHub Search API 兜底（拿不到日增，靠历史快照算）
// 环境变量：SOURCE / SINCE / RADAR_DATE / GITHUB_TOKEN
// 输出：data/raw/<date>.json（schemaVersion=1，含逐源采集状态）

import fs from 'node:fs/promises';
import path from 'node:path';
import { pathToFileURL, fileURLToPath } from 'node:url';
import { requestText, requestJson } from './lib/http.mjs';
import { SCHEMA_VERSION, assertPayload } from './lib/schema.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const OUT_DIR = path.join(ROOT, 'data', 'raw');
const UA = 'trend-radar/1.0 (+https://github.com/hhxpoint/trend-radar)';
const TOKEN = process.env.GITHUB_TOKEN || process.env.GH_TOKEN || '';

export const today = (now = Date.now()) =>
  new Intl.DateTimeFormat('sv-SE', { timeZone: 'Asia/Shanghai' }).format(new Date(now));

export const daysAgo = (n) => new Date(Date.now() - n * 864e5).toISOString().slice(0, 10);

export function decodeEntities(s) {
  return s
    .replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/&#x27;/g, "'")
    .replace(/&nbsp;/g, ' ').replace(/&#(\d+);/g, (_, d) => String.fromCharCode(d));
}

export function stripTags(s) {
  return decodeEntities(s.replace(/<[^>]+>/g, ' ')).replace(/\s+/g, ' ').trim();
}

export function parseNum(s) {
  if (!s) return null;
  const m = String(s).replace(/,/g, '').trim().match(/^([\d.]+)\s*([kKmM]?)/);
  if (!m) return null;
  let n = parseFloat(m[1]);
  if (/k/i.test(m[2])) n *= 1e3;
  if (/m/i.test(m[2])) n *= 1e6;
  return Math.round(n);
}

// Trending 页里会出现赞助商等非仓库链接（如 /sponsors/xxx），必须跳过。
const NON_REPO_OWNERS = new Set([
  'sponsors', 'topics', 'collections', 'trending', 'features', 'marketplace',
  'login', 'signup', 'about', 'pricing', 'settings', 'organizations', 'orgs',
  'users', 'explore', 'apps', 'codespaces', 'security', 'enterprise',
  'customer-stories', 'readme', 'site', 'contact', 'team', 'join', 'sessions',
]);

export function pickRepoName(block) {
  for (const m of block.matchAll(/href="\/([A-Za-z0-9_.-]+\/[A-Za-z0-9_.-]+)"/g)) {
    const owner = m[1].split('/')[0];
    if (NON_REPO_OWNERS.has(owner.toLowerCase())) continue;
    return m[1];
  }
  return null;
}

export function parseTrendingHtml(html) {
  const chunks = html.split('<article class="Box-row"').slice(1);
  const repos = [];
  for (const c of chunks) {
    const fullName = pickRepoName(c);
    if (!fullName) continue;
    const descMatch = c.match(/<p[^>]*class="[^"]*col-9[^"]*"[^>]*>([\s\S]*?)<\/p>/);
    const langMatch = c.match(/itemprop="programmingLanguage">([^<]+)</);
    const todayMatch = c.match(/([\d,]+)\s+stars?\s+(?:today|this week)/);
    const starLink = c.match(/href="\/[^/]+\/[^/]+\/stargazers"[^>]*>([\s\S]*?)<\/a>/);
    const forkLink = c.match(/href="\/[^/]+\/[^/]+\/forks"[^>]*>([\s\S]*?)<\/a>/);

    repos.push({
      fullName,
      description: descMatch ? stripTags(descMatch[1]) : '',
      language: langMatch ? langMatch[1].trim() : null,
      stars: starLink ? parseNum(stripTags(starLink[1])) : null,
      forks: forkLink ? parseNum(stripTags(forkLink[1])) : null,
      starsToday: todayMatch ? parseNum(todayMatch[1]) : null,
      url: `https://github.com/${fullName}`,
      topics: [],
      createdAt: null,
      pushedAt: null,
    });
  }
  return repos;
}

async function fetchText(url) {
  return requestText(url, {
    retries: 2,
    timeoutMs: 30_000,
    headers: {
      'User-Agent': UA,
      Accept: 'text/html',
      'Accept-Language': 'en-US,en;q=0.9',
    },
  });
}

export async function fetchFromTrending(since = 'daily') {
  const repos = [];
  const sources = [];
  const seen = new Set();
  const urls = [
    `https://github.com/trending?since=${since}`,
    `https://github.com/trending/typescript?since=${since}`,
    `https://github.com/trending/python?since=${since}`,
  ];
  for (const url of urls) {
    try {
      const html = await fetchText(url);
      const parsed = parseTrendingHtml(html);
      let added = 0;
      for (const repo of parsed) {
        if (seen.has(repo.fullName)) continue;
        seen.add(repo.fullName);
        repos.push(repo);
        added += 1;
      }
      sources.push({ name: url, ok: true, count: added, error: null });
    } catch (error) {
      const message = String(error?.message ?? error).slice(0, 200);
      sources.push({ name: url, ok: false, count: 0, error: message });
      console.error(`[warn] trending 采集失败 ${url}: ${message}`);
    }
  }
  if (!repos.length) throw new Error('trending 通道未采集到任何仓库');
  return { repos, sources };
}

async function ghApi(endpoint) {
  if (!TOKEN) throw new Error('search 模式需要 GITHUB_TOKEN');
  return requestJson(`https://api.github.com${endpoint}`, {
    retries: 2,
    timeoutMs: 30_000,
    headers: {
      Authorization: `Bearer ${TOKEN}`,
      Accept: 'application/vnd.github+json',
      'X-GitHub-Api-Version': '2022-11-28',
      'User-Agent': UA,
    },
  });
}

export async function fetchFromSearch() {
  const queries = [
    {
      name: `created>${daysAgo(30)} stars>250`,
      endpoint: `/search/repositories?q=${encodeURIComponent(`created:>${daysAgo(30)} stars:>250 fork:false archived:false`)}&sort=stars&order=desc&per_page=60`,
    },
    {
      name: `pushed>${daysAgo(7)} stars>10000`,
      endpoint: `/search/repositories?q=${encodeURIComponent(`pushed:>${daysAgo(7)} stars:>10000 fork:false archived:false`)}&sort=stars&order=desc&per_page=100`,
    },
    {
      name: `created>${daysAgo(90)} stars>1000`,
      endpoint: `/search/repositories?q=${encodeURIComponent(`created:>${daysAgo(90)} stars:>1000 fork:false archived:false`)}&sort=stars&order=desc&per_page=60`,
    },
  ];
  const seen = new Set();
  const repos = [];
  const sources = [];
  for (const query of queries) {
    try {
      const data = await ghApi(query.endpoint);
      let added = 0;
      for (const item of data.items || []) {
        if (seen.has(item.full_name)) continue;
        seen.add(item.full_name);
        repos.push({
          fullName: item.full_name,
          description: item.description || '',
          language: item.language || null,
          stars: item.stargazers_count ?? null,
          forks: item.forks_count ?? null,
          starsToday: null, // 无历史快照时为空，报告层用 delta 或标注“首次快照”
          url: item.html_url,
          topics: item.topics || [],
          createdAt: item.created_at ?? null,
          pushedAt: item.pushed_at ?? null,
        });
        added += 1;
      }
      sources.push({ name: `search:${query.name}`, ok: true, count: added, error: null });
    } catch (error) {
      const message = String(error?.message ?? error).slice(0, 200);
      sources.push({ name: `search:${query.name}`, ok: false, count: 0, error: message });
      console.error(`[warn] search 查询失败 ${query.name}: ${message}`);
    }
  }
  if (!repos.length) throw new Error('search 通道未采集到任何仓库');
  return { repos, sources };
}

export function parseArgs(argv = process.argv.slice(2), env = process.env) {
  const read = (name, fallback) => {
    const prefix = `--${name}=`;
    const hit = argv.find((arg) => arg.startsWith(prefix));
    if (hit) return hit.slice(prefix.length);
    const envName = name.toUpperCase().replace(/-/g, '_');
    return env[envName] ?? fallback;
  };
  return {
    source: read('source', 'trending'),
    since: read('since', 'daily'),
    date: read('date', env.RADAR_DATE || null),
  };
}

export async function main(argv = process.argv.slice(2)) {
  const { source, since, date } = parseArgs(argv);
  if (!['trending', 'search'].includes(source)) {
    throw new Error(`unknown --source=${source} (expected "trending" or "search")`);
  }
  if (!['daily', 'weekly'].includes(since)) {
    throw new Error(`unknown --since=${since} (expected "daily" or "weekly")`);
  }
  const day = date || today();
  if (!/^\d{4}-\d{2}-\d{2}$/.test(day)) throw new Error(`invalid date: ${day}`);

  await fs.mkdir(OUT_DIR, { recursive: true });
  const { repos, sources } = source === 'search'
    ? await fetchFromSearch()
    : await fetchFromTrending(since);

  const payload = {
    schemaVersion: SCHEMA_VERSION,
    date: day,
    source,
    since,
    generatedAt: new Date().toISOString(),
    count: repos.length,
    sources,
    repos,
  };
  assertPayload(payload);

  const file = path.join(OUT_DIR, `${day}.json`);
  await fs.writeFile(file, `${JSON.stringify(payload, null, 2)}\n`, 'utf8');
  const degraded = sources.filter((s) => !s.ok).length;
  console.log(
    `[ok] ${source} -> ${repos.length} repos${degraded ? ` (${degraded} source(s) failed)` : ''} -> ${path.relative(ROOT, file)}`,
  );
}

const invokedDirectly = process.argv[1] && pathToFileURL(process.argv[1]).href === import.meta.url;
if (invokedDirectly) {
  main().catch((err) => {
    console.error(`[error] ${err.message}`);
    process.exit(1);
  });
}
