import test from 'node:test';
import assert from 'node:assert/strict';
import { classify, heatScore, describeHeat } from '../scripts/lib/scoring.mjs';

test('classify 命中 AI/LLM，而不是被 ai 子串误伤', () => {
  const tracks = classify({
    fullName: 'acme/rocket',
    description: 'LLM agent runtime with MCP support',
    topics: ['rag'],
  });
  assert.equal(tracks[0], 'AI/LLM');

  const zsh = classify({
    fullName: 'ohmyzsh/ohmyzsh',
    description: 'A delightful framework for managing your zsh configuration',
    topics: [],
  });
  assert.ok(!zsh.includes('AI/LLM'));
});

test('classify 无命中时回退 other', () => {
  assert.deepEqual(classify({ fullName: 'a/b', description: '', topics: [] }), ['other']);
});

test('heatScore 单调、且有界', () => {
  const strong = heatScore({ stars: 80_000, starsToday: 1_400, description: 'LLM agent platform for teams' });
  const weak = heatScore({ stars: 300, starsToday: 2, description: 'tiny util' });
  assert.ok(strong > weak, `${strong} should beat ${weak}`);
  for (const score of [strong, weak, heatScore({ stars: 0 })]) {
    assert.ok(Number.isInteger(score) && score >= 1 && score <= 100);
  }
});

test('describeHeat 阈值', () => {
  assert.equal(describeHeat(80), '爆款');
  assert.equal(describeHeat(65), '强趋势');
  assert.equal(describeHeat(45), '值得看');
  assert.equal(describeHeat(44), '观察');
});
