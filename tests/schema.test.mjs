import test from 'node:test';
import assert from 'node:assert/strict';
import { SCHEMA_VERSION, validatePayload, assertPayload } from '../scripts/lib/schema.mjs';

const repo = {
  fullName: 'acme/rocket',
  url: 'https://github.com/acme/rocket',
  description: 'demo',
  language: 'TypeScript',
  stars: 10,
  forks: 1,
  starsToday: 2,
  createdAt: '2026-01-01T00:00:00.000Z',
  topics: [],
};

const payload = {
  schemaVersion: SCHEMA_VERSION,
  date: '2026-12-13',
  source: 'trending',
  since: 'daily',
  count: 1,
  repos: [repo],
};

test('合法 payload 通过', () => {
  assert.deepEqual(validatePayload(payload), { ok: true, errors: [] });
});

test('版本、日期、来源错误被捕获', () => {
  const result = validatePayload({ ...payload, schemaVersion: 9, date: '2026/12/13', source: 'x' });
  assert.equal(result.ok, false);
  assert.ok(result.errors.some((e) => e.includes('schemaVersion')));
  assert.ok(result.errors.some((e) => e.includes('date')));
  assert.ok(result.errors.some((e) => e.includes('source')));
});

test('重复仓库与负数 star 被捕获', () => {
  const result = validatePayload({
    ...payload,
    repos: [repo, { ...repo, stars: -1 }],
  });
  assert.equal(result.ok, false);
  assert.ok(result.errors.some((e) => e.includes('duplicate')));
  assert.ok(result.errors.some((e) => e.includes('stars')));
});

test('fullName 与 url 形状校验', () => {
  const result = validatePayload({
    ...payload,
    repos: [{ ...repo, fullName: 'no-slash', url: 'ftp://x' }],
  });
  assert.equal(result.ok, false);
  assert.ok(result.errors.some((e) => e.includes('fullName')));
  assert.ok(result.errors.some((e) => e.includes('url')));
});

test('assertPayload 抛出可读错误', () => {
  assert.throws(
    () => assertPayload({ ...payload, repos: 'nope' }, 'raw'),
    /raw is invalid: repos must be an array/,
  );
});
