// 维护健康度：用 API 信号回答“这个仓库还活着吗”。star 衡量过去，健康度衡量未来。
import { HttpError, request, requestJson } from './http.mjs';

const API = 'https://api.github.com';
const UA = 'trend-radar/1.0 (+https://github.com/hhxpoint/trend-radar)';
const DAY = 86_400_000;

/** 从 Link 头里取最后一页页码（GitHub 分页总数）。没有 Link 时返回 null。 */
export function parseLastPage(linkHeader) {
  if (!linkHeader) return null;
  const match = /<([^>]+)>\s*;\s*rel="last"/.exec(linkHeader);
  if (!match) return null;
  try {
    const page = Number(new URL(match[1]).searchParams.get('page'));
    return Number.isFinite(page) ? page : null;
  } catch {
    return null;
  }
}

const daysAgo = (iso, now) => (iso ? Math.max(0, Math.floor((now - Date.parse(iso)) / DAY)) : null);

/**
 * 纯函数判定，便于测试：
 * - stopped  : 最近合并 > 90 天
 * - flooded  : 开放 PR ≥ 1000，队列已被 PR 洪水淹没（无论是否还在合并）
 * - backlog  : 开放 PR ≥ 30 且合并已停滞 > 30 天
 * - slowing  : 最近合并 > 45 天
 * - quiet    : 开放 PR 为 0 且没有任何合并记录（仓库不走 PR 流程，或 PR 功能不可见）
 * - active   : 其余有合并记录的情况
 * - unknown  : 信号缺失（API 失败）
 */
export function healthVerdict({ lastMergedAt = null, openPulls = null, pushedAt = null, now = Date.now() } = {}) {
  const mergeLagDays = daysAgo(lastMergedAt, now);
  const pushLagDays = daysAgo(pushedAt, now);
  const flags = [];
  if (mergeLagDays !== null && mergeLagDays > 90) flags.push('stopped');
  else if (mergeLagDays !== null && mergeLagDays > 45) flags.push('slowing');
  if (openPulls !== null && openPulls >= 30 && (mergeLagDays === null || mergeLagDays > 30)) flags.push('backlog');
  if (openPulls !== null && openPulls >= 1000) flags.push('flooded');

  let level = 'unknown';
  if (flags.includes('stopped')) level = 'stopped';
  else if (flags.includes('flooded')) level = 'flooded';
  else if (flags.includes('backlog')) level = 'backlog';
  else if (flags.includes('slowing')) level = 'slowing';
  else if (openPulls === 0 && mergeLagDays === null) level = 'quiet';
  else if (mergeLagDays !== null) level = 'active';
  return { level, mergeLagDays, pushLagDays, openPulls, lastMergedAt, pushedAt, flags };
}

const LABELS = {
  active: '🟢 活跃',
  slowing: '🟡 放缓',
  backlog: '🟠 积压',
  flooded: '🟠 PR 淹没',
  quiet: '⚪ 无 PR 记录',
  stopped: '🔴 停摆',
  unknown: '— 未知',
};

export function healthLabel(health) {
  return LABELS[health?.level] ?? LABELS.unknown;
}

/** 单个仓库的健康度。任何失败都降级为 unknown，不阻塞日报。 */
export async function fetchRepoHealth(fullName, options = {}) {
  const { token, fetchImpl, sleepImpl, now = Date.now(), retries = 1 } = options;
  const headers = { Accept: 'application/vnd.github+json', 'User-Agent': UA };
  if (token) headers.Authorization = `Bearer ${token}`;
  const opts = { headers, fetchImpl, sleepImpl, retries };
  try {
    const repo = await requestJson(`${API}/repos/${fullName}`, opts);
    // 仓库可能被改名/转移：后续接口必须用 API 返回的规范全名，否则会 404。
    const canonical = typeof repo.full_name === 'string' && repo.full_name ? repo.full_name : fullName;
    let openPulls = null;
    let lastMergedAt = null;
    try {
      const openRes = await request(`${API}/repos/${canonical}/pulls?state=open&per_page=1`, opts);
      openPulls = parseLastPage(openRes.headers.get('link')) ?? (await openRes.json()).length;
      const closedRes = await request(
        `${API}/repos/${canonical}/pulls?state=closed&sort=updated&direction=desc&per_page=30`,
        opts,
      );
      const closed = await closedRes.json();
      lastMergedAt = Array.isArray(closed)
        ? closed.reduce((latest, pr) => (pr.merged_at && (!latest || pr.merged_at > latest) ? pr.merged_at : latest), null)
        : null;
    } catch (error) {
      // 少数仓库对 /pulls 返回 404（PR 功能未启用/不可见），按“无 PR 记录”处理。
      if (!(error instanceof HttpError && error.status === 404)) throw error;
      openPulls = 0;
    }
    const verdict = healthVerdict({
      lastMergedAt,
      openPulls: Number.isFinite(openPulls) ? openPulls : null,
      pushedAt: repo.pushed_at ?? null,
      now,
    });
    return {
      ...verdict,
      archived: Boolean(repo.archived),
      movedTo: canonical !== fullName ? canonical : null,
      error: null,
    };
  } catch (error) {
    return {
      level: 'unknown',
      mergeLagDays: null,
      pushLagDays: null,
      openPulls: null,
      lastMergedAt: null,
      pushedAt: null,
      flags: [],
      archived: null,
      movedTo: null,
      error: String(error?.message ?? error).slice(0, 200),
    };
  }
}
