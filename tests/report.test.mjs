import test from 'node:test';
import assert from 'node:assert/strict';
import {
  enrich,
  dailyCell,
  table,
  medianOf,
  healthTable,
  languageDistribution,
  MAX_BASELINE_DAYS,
} from '../scripts/generate-report.mjs';

const NOW = Date.parse('2026-01-11T00:00:00.000Z');

const one = {
  fullName: 'acme/rocket',
  url: 'https://github.com/acme/rocket',
  description: 'LLM agent | runtime',
  language: 'TypeScript',
  stars: 1_000,
  starsToday: null,
  createdAt: '2026-01-01T00:00:00.000Z',
  topics: [],
};
const two = {
  fullName: 'beta/delta',
  url: 'https://github.com/beta/delta',
  description: 'backend framework',
  language: 'Go',
  stars: 50,
  starsToday: 500,
  createdAt: null,
  topics: [],
};

test('enrich 用快照算日增并派生年龄/均值', () => {
  const rows = enrich([one, two], { [one.fullName]: 900 }, NOW);
  const rocket = rows.find((r) => r.fullName === one.fullName);
  const delta = rows.find((r) => r.fullName === two.fullName);

  assert.equal(rocket.starsToday, 100);
  assert.equal(rocket.deltaFromSnapshot, 100);
  assert.equal(rocket.ageDays, 10);
  assert.equal(rocket.avgStarsPerDay, 100);
  assert.ok(rocket.heat >= 1 && rocket.heat <= 100);

  assert.equal(delta.starsToday, 500);
  assert.equal(delta.deltaFromSnapshot, null);
  assert.equal(delta.ageDays, null);
  assert.equal(delta.avgStarsPerDay, null);
});

test('dailyCell 三种形态', () => {
  assert.equal(dailyCell({ starsToday: 1_234 }), '+1,234');
  assert.equal(dailyCell({ starsToday: null, avgStarsPerDay: 56 }), '~56');
  assert.equal(dailyCell({ starsToday: null, avgStarsPerDay: null }), '—');
});

test('medianOf 处理奇偶与空集', () => {
  assert.equal(medianOf([3, 1, 2]), 2);
  assert.equal(medianOf([10, 20, 30, 40]), 25);
  assert.equal(medianOf([]), null);
  assert.equal(medianOf([null, undefined]), null);
});

test('table 转义竖线并渲染排名', () => {
  const rows = enrich([one], null, NOW);
  const md = table(rows);
  assert.ok(md.includes('| # | 仓库 |'));
  assert.ok(md.includes('LLM agent \\| runtime'));
  assert.ok(md.includes('[acme/rocket](https://github.com/acme/rocket)'));
});

test('healthTable 渲染判定与积压', () => {
  const md = healthTable([{
    fullName: 'acme/stalled',
    url: 'https://github.com/acme/stalled',
    health: { level: 'stopped', mergeLagDays: 120, openPulls: 95, pushLagDays: 2, archived: false },
  }]);
  assert.ok(md.includes('🔴 停摆'));
  assert.ok(md.includes('95'));
  assert.ok(md.includes('120 天前'));
});

test('languageDistribution 降序', () => {
  assert.deepEqual(languageDistribution([one, two, { ...one, fullName: 'x/y', language: 'TypeScript' }]), [
    ['TypeScript', 2],
    ['Go', 1],
  ]);
});

test('基准快照时效上限为 3 天', () => {
  assert.equal(MAX_BASELINE_DAYS, 3);
});
