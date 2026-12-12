import test from 'node:test';
import assert from 'node:assert/strict';
import { parseLastPage, healthVerdict, healthLabel, fetchRepoHealth } from '../scripts/lib/health.mjs';

const NOW = Date.parse('2026-06-01T00:00:00.000Z');
const isoDaysAgo = (days) => new Date(NOW - days * 86_400_000).toISOString();

test('parseLastPage 解析分页总数', () => {
  assert.equal(parseLastPage(null), null);
  assert.equal(parseLastPage('<https://api.github.com/x?page=2>; rel="next"'), null);
  assert.equal(
    parseLastPage('<https://api.github.com/x?page=2>; rel="next", <https://api.github.com/x?page=42>; rel="last"'),
    42,
  );
  assert.equal(parseLastPage('garbage'), null);
});

test('healthVerdict 分档', () => {
  assert.equal(healthVerdict({ lastMergedAt: isoDaysAgo(10), openPulls: 3, now: NOW }).level, 'active');
  assert.equal(healthVerdict({ lastMergedAt: isoDaysAgo(50), openPulls: 3, now: NOW }).level, 'slowing');
  assert.equal(healthVerdict({ lastMergedAt: isoDaysAgo(120), openPulls: 3, now: NOW }).level, 'stopped');
  assert.equal(healthVerdict({ lastMergedAt: isoDaysAgo(40), openPulls: 95, now: NOW }).level, 'backlog');
  assert.equal(healthVerdict({ lastMergedAt: isoDaysAgo(120), openPulls: 95, now: NOW }).level, 'stopped');
  assert.equal(healthVerdict({ lastMergedAt: null, openPulls: 95, now: NOW }).level, 'backlog');
  assert.equal(healthVerdict({ lastMergedAt: isoDaysAgo(0), openPulls: 34_615, now: NOW }).level, 'flooded');
  assert.equal(healthVerdict({ lastMergedAt: null, openPulls: 0, now: NOW }).level, 'quiet');
  assert.equal(healthVerdict({ lastMergedAt: null, openPulls: null, now: NOW }).level, 'unknown');
});

test('healthLabel 覆盖所有档位', () => {
  assert.equal(healthLabel({ level: 'stopped' }), '🔴 停摆');
  assert.equal(healthLabel({ level: 'flooded' }), '🟠 PR 淹没');
  assert.equal(healthLabel({ level: 'quiet' }), '⚪ 无 PR 记录');
  assert.equal(healthLabel({ level: 'backlog' }), '🟠 积压');
  assert.equal(healthLabel({ level: 'slowing' }), '🟡 放缓');
  assert.equal(healthLabel({ level: 'active' }), '🟢 活跃');
  assert.equal(healthLabel(null), '— 未知');
});

const jsonResp = (body, headers = {}) =>
  new Response(JSON.stringify(body), { status: 200, headers });

test('fetchRepoHealth 汇总 repo、开放 PR 数、最近合并', async () => {
  const fetchImpl = async (url) => {
    if (url.endsWith('/repos/acme/rocket')) {
      return jsonResp({ pushed_at: isoDaysAgo(2), archived: false });
    }
    if (url.includes('/pulls?state=open')) {
      return jsonResp([{}], {
        link: '<https://api.github.com/repositories/1/pulls?state=open&per_page=1&page=42>; rel="last"',
      });
    }
    if (url.includes('/pulls?state=closed')) {
      return jsonResp([
        { merged_at: isoDaysAgo(120) },
        { merged_at: isoDaysAgo(10) },
        { merged_at: null },
      ]);
    }
    throw new Error(`unexpected url ${url}`);
  };

  const health = await fetchRepoHealth('acme/rocket', {
    token: 't',
    fetchImpl,
    sleepImpl: async () => {},
    now: NOW,
  });

  assert.equal(health.level, 'active');
  assert.equal(health.mergeLagDays, 10);
  assert.equal(health.openPulls, 42);
  assert.equal(health.pushLagDays, 2);
  assert.equal(health.lastMergedAt, isoDaysAgo(10));
  assert.equal(health.error, null);
});

test('fetchRepoHealth 对改名仓库使用规范全名', async () => {
  const seen = [];
  const fetchImpl = async (url) => {
    seen.push(url);
    if (url.endsWith('/repos/old/name')) {
      return jsonResp({ full_name: 'new/name', pushed_at: isoDaysAgo(1), archived: false });
    }
    if (url.includes('/repos/new/name/pulls?state=open')) return jsonResp([]);
    if (url.includes('/repos/new/name/pulls?state=closed')) return jsonResp([{ merged_at: isoDaysAgo(1) }]);
    throw new Error(`unexpected url ${url}`);
  };
  const health = await fetchRepoHealth('old/name', {
    token: 't',
    fetchImpl,
    sleepImpl: async () => {},
    now: NOW,
  });
  assert.equal(health.movedTo, 'new/name');
  assert.equal(health.openPulls, 0);
  assert.equal(health.level, 'active');
  assert.ok(seen.every((url) => !url.includes('/repos/old/name/pulls')));
});

test('fetchRepoHealth 对 /pulls 404 降级为无 PR 记录', async () => {
  const fetchImpl = async (url) => {
    if (url.endsWith('/repos/acme/nopr')) {
      return jsonResp({ full_name: 'acme/nopr', pushed_at: isoDaysAgo(1), archived: false });
    }
    if (url.includes('/pulls?state=open')) {
      return new Response('Not Found', { status: 404 });
    }
    throw new Error(`unexpected url ${url}`);
  };
  const health = await fetchRepoHealth('acme/nopr', {
    token: 't',
    fetchImpl,
    sleepImpl: async () => {},
    now: NOW,
  });
  assert.equal(health.level, 'quiet');
  assert.equal(health.openPulls, 0);
  assert.equal(health.error, null);
});

test('fetchRepoHealth 失败时降级为 unknown', async () => {
  const health = await fetchRepoHealth('acme/broken', {
    token: 't',
    fetchImpl: async () => { throw new TypeError('network down'); },
    sleepImpl: async () => {},
    retries: 0,
    now: NOW,
  });
  assert.equal(health.level, 'unknown');
  assert.match(health.error, /network down/);
});
