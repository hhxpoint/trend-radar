// 给当日 raw 数据补维护健康度。只查 Top N，控制 API 配额；失败降级不阻塞。
import { readdir, readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { assertPayload } from './lib/schema.mjs';
import { fetchRepoHealth } from './lib/health.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const RAW_DIR = path.join(ROOT, 'data', 'raw');
const TOP = Math.max(0, Number(process.env.HEALTH_TOP ?? 12));
const CONCURRENCY = 3;
const DATE_RE = /^\d{4}-\d{2}-\d{2}\.json$/;

async function latestRawFile() {
  const names = (await readdir(RAW_DIR)).filter((name) => DATE_RE.test(name)).sort();
  if (!names.length) throw new Error(`no raw snapshots in ${RAW_DIR}`);
  return path.join(RAW_DIR, names[names.length - 1]);
}

async function mapLimit(items, limit, worker) {
  const results = new Array(items.length);
  let next = 0;
  const runners = Array.from({ length: Math.min(limit, items.length) }, async () => {
    while (next < items.length) {
      const index = next;
      next += 1;
      results[index] = await worker(items[index], index);
    }
  });
  await Promise.all(runners);
  return results;
}

async function main() {
  const file = process.env.RADAR_DATE
    ? path.join(RAW_DIR, `${process.env.RADAR_DATE}.json`)
    : await latestRawFile();
  const payload = JSON.parse(await readFile(file, 'utf8'));
  assertPayload(payload, file);

  const token = process.env.GITHUB_TOKEN || process.env.GH_TOKEN || '';
  if (!token) {
    console.warn('[enrich] no GITHUB_TOKEN; skipping health enrichment');
    return;
  }

  const targets = payload.repos.slice(0, TOP);
  const startedAt = Date.now();
  await mapLimit(targets, CONCURRENCY, async (repo) => {
    repo.health = await fetchRepoHealth(repo.fullName, { token, retries: 1 });
  });
  payload.healthUpdatedAt = new Date().toISOString();
  await writeFile(file, `${JSON.stringify(payload, null, 2)}\n`);

  const ok = targets.filter((repo) => repo.health?.level !== 'unknown').length;
  const unknown = targets.length - ok;
  console.log(
    `[enrich] ${ok}/${targets.length} repos with health, ${unknown} unknown, ${Date.now() - startedAt}ms -> ${path.relative(ROOT, file)}`,
  );
}

main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
