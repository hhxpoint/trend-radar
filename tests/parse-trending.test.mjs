import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {
  parseTrendingHtml,
  parseNum,
  pickRepoName,
  stripTags,
  parseArgs,
} from '../scripts/fetch-trending.mjs';

const html = fs.readFileSync(new URL('./fixtures/trending.html', import.meta.url), 'utf8');

test('parseTrendingHtml 跳过 sponsor 链接并解析字段', () => {
  const repos = parseTrendingHtml(html);
  assert.equal(repos.length, 3);

  const [rocket, delta, zeta] = repos;
  assert.equal(rocket.fullName, 'acme/rocket');
  assert.equal(rocket.description, 'A fast rocket for LLM agents & tools');
  assert.equal(rocket.language, 'TypeScript');
  assert.equal(rocket.stars, 12_345);
  assert.equal(rocket.forks, 678);
  assert.equal(rocket.starsToday, 1_234);
  assert.equal(rocket.url, 'https://github.com/acme/rocket');

  assert.equal(delta.fullName, 'beta/delta');
  assert.equal(delta.language, 'Python');
  assert.equal(delta.stars, 9_001);
  assert.equal(delta.forks, null);
  assert.equal(delta.description, '');
  assert.equal(delta.starsToday, 87);

  assert.equal(zeta.fullName, 'gamma/zeta');
  assert.equal(zeta.language, null);
  assert.equal(zeta.starsToday, null);
});

test('pickRepoName 忽略非仓库 owner', () => {
  assert.equal(pickRepoName('<a href="/sponsors/x">s</a><a href="/acme/rocket">r</a>'), 'acme/rocket');
  assert.equal(pickRepoName('<a href="/sponsors/x">s</a>'), null);
});

test('parseNum 支持千分位与 k/m 后缀', () => {
  assert.equal(parseNum('12,345'), 12_345);
  assert.equal(parseNum('1.2k'), 1_200);
  assert.equal(parseNum('3M'), 3_000_000);
  assert.equal(parseNum('not a number'), null);
  assert.equal(parseNum(''), null);
});

test('stripTags 解码实体并压缩空白', () => {
  assert.equal(stripTags('<b>fast</b> &amp;  lean\n  tool'), 'fast & lean tool');
});

test('parseArgs 支持 CLI 与环境变量回退', () => {
  assert.deepEqual(parseArgs(['--source=search', '--since=weekly'], {}), {
    source: 'search',
    since: 'weekly',
    date: null,
  });
  assert.deepEqual(parseArgs([], { SOURCE: 'search', SINCE: 'weekly', RADAR_DATE: '2026-01-02' }), {
    source: 'search',
    since: 'weekly',
    date: '2026-01-02',
  });
});
