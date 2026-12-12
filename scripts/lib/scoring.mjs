// 热度评分与赛道分类 —— 纯函数，便于测试与复用。

const TRACKS = {
  'AI/LLM': [
    'ai', 'llm', 'agent', 'gpt', 'rag', 'mcp', 'copilot', 'claude', 'gemini',
    'diffusion', 'transformer', 'embedding', 'vector', 'inference', 'fine-tune',
    'prompt', 'chatbot', 'multimodal', 'openai', 'agentic',
  ],
  'dev-tool': [
    'cli', 'sdk', 'framework', 'template', 'boilerplate', 'starter', 'scaffold',
    'devtool', 'compiler', 'linter', 'parser', 'runtime', 'build', 'bundler',
  ],
  'infra': [
    'kubernetes', 'docker', 'serverless', 'edge', 'proxy', 'gateway',
    'database', 'storage', 'distributed', 'observability', 'deploy', 'cloud',
  ],
  'frontend': [
    'react', 'vue', 'svelte', 'tailwind', 'component', 'ui', 'design-system',
    'css', 'animation', 'browser', 'electron',
  ],
  'data': [
    'pipeline', 'etl', 'analytics', 'visualization', 'chart', 'dashboard',
    'sql', 'spreadsheet', 'scraping', 'crawler',
  ],
  'learning': [
    'awesome', 'tutorial', 'course', 'book', 'guide', 'roadmap', 'interview',
    'cheatsheet', 'examples', 'paper',
  ],
};

const escapeRe = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const kwCache = new Map();
function kwRegex(kw) {
  if (!kwCache.has(kw)) {
    // 单词边界匹配：避免 ai 命中 email/maintain、ui 命中 build/guide、rag 命中 storage
    kwCache.set(kw, new RegExp(`(?<![a-z0-9])${escapeRe(kw)}(?![a-z0-9])`, 'i'));
  }
  return kwCache.get(kw);
}

// 返回按“命中关键词数”降序排列的赛道，首个即主赛道。
export function classify(repo) {
  const text = `${repo.fullName || ''} ${repo.description || ''} ${(repo.topics || []).join(' ')}`;
  const scored = [];
  for (const [track, keywords] of Object.entries(TRACKS)) {
    let hits = 0;
    for (const kw of keywords) if (kwRegex(kw).test(text)) hits++;
    if (hits) scored.push([track, hits]);
  }
  scored.sort((a, b) => b[1] - a[1]);
  return scored.length ? scored.map(([track]) => track) : ['other'];
}

// 0-100。优先用“今日增量”（trending 真实数据），缺失时退化为“平均日增 × 年龄加成”。
export function heatScore(repo) {
  const total = repo.stars ?? 0;
  const today = repo.starsToday ?? null;
  const avgDaily = repo.avgStarsPerDay ?? null;
  let score = 0;

  if (today != null && today > 0) {
    score += Math.min(56, Math.log10(today + 1) * 17);
    score += Math.min(18, (today / Math.max(total, 1)) * 600);
  } else if (avgDaily != null && avgDaily > 0) {
    score += Math.min(56, Math.log10(avgDaily + 1) * 17);
    if (repo.ageDays != null && repo.ageDays <= 90) score += 8;
    else if (repo.ageDays != null && repo.ageDays <= 365) score += 4;
  }

  score += Math.min(22, Math.log10(total + 1) * 4.6);

  const tracks = classify(repo);
  if (tracks.includes('AI/LLM')) score += 10;
  else if (tracks.some((t) => t !== 'other')) score += 5;

  if ((repo.description || '').length > 30) score += 3;

  return Math.max(1, Math.min(100, Math.round(score)));
}

export function describeHeat(score) {
  if (score >= 80) return '爆款';
  if (score >= 65) return '强趋势';
  if (score >= 45) return '值得看';
  return '观察';
}

export { TRACKS };
