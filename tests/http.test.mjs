import test from 'node:test';
import assert from 'node:assert/strict';
import { request, HttpError, isRetryableStatus } from '../scripts/lib/http.mjs';

const resp = (body, init = {}) => new Response(body, init);

test('非重试状态码（404）立即失败且不 sleep', async () => {
  let calls = 0;
  const fetchImpl = async () => {
    calls += 1;
    return resp('missing', { status: 404 });
  };
  await assert.rejects(
    () => request('https://example.test/x', {
      fetchImpl,
      sleepImpl: async () => assert.fail('must not sleep on 404'),
    }),
    (error) => error instanceof HttpError && error.status === 404,
  );
  assert.equal(calls, 1);
});

test('5xx 退避后重试成功', async () => {
  const sleeps = [];
  let calls = 0;
  const fetchImpl = async () => {
    calls += 1;
    return calls === 1 ? resp('boom', { status: 500 }) : resp('ok', { status: 200 });
  };
  const res = await request('https://example.test/x', {
    fetchImpl,
    retries: 2,
    backoffMs: 100,
    sleepImpl: async (ms) => { sleeps.push(ms); },
  });
  assert.equal(await res.text(), 'ok');
  assert.equal(calls, 2);
  assert.deepEqual(sleeps, [100]);
});

test('429 遵循 Retry-After', async () => {
  const sleeps = [];
  let calls = 0;
  const fetchImpl = async () => {
    calls += 1;
    return calls === 1
      ? resp('slow down', { status: 429, headers: { 'retry-after': '2' } })
      : resp('ok', { status: 200 });
  };
  const res = await request('https://example.test/x', {
    fetchImpl,
    sleepImpl: async (ms) => { sleeps.push(ms); },
  });
  assert.equal(res.status, 200);
  assert.deepEqual(sleeps, [2000]);
});

test('网络错误重试后成功', async () => {
  const sleeps = [];
  let calls = 0;
  const fetchImpl = async () => {
    calls += 1;
    if (calls === 1) throw new TypeError('fetch failed');
    return resp('ok', { status: 200 });
  };
  const res = await request('https://example.test/x', {
    fetchImpl,
    retries: 1,
    backoffMs: 100,
    sleepImpl: async (ms) => { sleeps.push(ms); },
  });
  assert.equal(await res.text(), 'ok');
  assert.deepEqual(sleeps, [100]);
});

test('重试耗尽后抛出最后一次 HttpError', async () => {
  let calls = 0;
  const fetchImpl = async () => {
    calls += 1;
    return resp('still down', { status: 503 });
  };
  await assert.rejects(
    () => request('https://example.test/x', {
      fetchImpl,
      retries: 1,
      backoffMs: 10,
      sleepImpl: async () => {},
    }),
    (error) => error instanceof HttpError && error.status === 503,
  );
  assert.equal(calls, 2);
});

test('isRetryableStatus 只放行 429 与 5xx', () => {
  assert.equal(isRetryableStatus(429), true);
  assert.equal(isRetryableStatus(500), true);
  assert.equal(isRetryableStatus(403), false);
  assert.equal(isRetryableStatus(404), false);
});
