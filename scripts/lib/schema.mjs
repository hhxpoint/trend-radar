// 数据契约：data/raw/<date>.json 的形状校验。零依赖，失败信息可读。

export const SCHEMA_VERSION = 1;

const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
const REPO_RE = /^[A-Za-z0-9_.-]+\/[A-Za-z0-9_.-]+$/;

const isFiniteNumber = (v) => typeof v === 'number' && Number.isFinite(v);

function validateRepo(repo, index, errors, seen) {
  const at = `repos[${index}]`;
  if (!repo || typeof repo !== 'object') {
    errors.push(`${at} must be an object`);
    return;
  }
  if (typeof repo.fullName !== 'string' || !REPO_RE.test(repo.fullName)) {
    errors.push(`${at}.fullName must look like owner/repo`);
  } else if (seen.has(repo.fullName)) {
    errors.push(`${at}.fullName duplicate: ${repo.fullName}`);
  } else {
    seen.add(repo.fullName);
  }
  if (typeof repo.url !== 'string' || !/^https?:\/\//.test(repo.url)) {
    errors.push(`${at}.url must be an http(s) URL`);
  }
  if (typeof repo.description !== 'string') errors.push(`${at}.description must be a string`);
  if (!(repo.language === null || typeof repo.language === 'string')) {
    errors.push(`${at}.language must be a string or null`);
  }
  for (const key of ['stars', 'forks', 'starsToday']) {
    const value = repo[key];
    if (!(value === null || value === undefined || (isFiniteNumber(value) && value >= 0))) {
      errors.push(`${at}.${key} must be a non-negative number or null`);
    }
  }
  if (!(repo.createdAt === null || repo.createdAt === undefined || typeof repo.createdAt === 'string')) {
    errors.push(`${at}.createdAt must be an ISO string or null`);
  }
  if (repo.topics !== undefined && !Array.isArray(repo.topics)) {
    errors.push(`${at}.topics must be an array`);
  }
}

export function validatePayload(payload) {
  const errors = [];
  if (!payload || typeof payload !== 'object' || Array.isArray(payload)) {
    return { ok: false, errors: ['payload must be an object'] };
  }
  if (payload.schemaVersion !== SCHEMA_VERSION) {
    errors.push(`schemaVersion must be ${SCHEMA_VERSION}, got ${JSON.stringify(payload.schemaVersion)}`);
  }
  if (typeof payload.date !== 'string' || !DATE_RE.test(payload.date)) {
    errors.push('date must be YYYY-MM-DD');
  }
  if (!['trending', 'search'].includes(payload.source)) {
    errors.push('source must be "trending" or "search"');
  }
  if (!Array.isArray(payload.repos)) {
    errors.push('repos must be an array');
  } else {
    const seen = new Set();
    payload.repos.forEach((repo, index) => validateRepo(repo, index, errors, seen));
  }
  return { ok: errors.length === 0, errors };
}

export function assertPayload(payload, label = 'payload') {
  const result = validatePayload(payload);
  if (!result.ok) {
    const preview = result.errors.slice(0, 5).join('; ');
    throw new Error(`${label} is invalid: ${preview}`);
  }
  return payload;
}
