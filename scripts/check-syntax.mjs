// 语法门禁：对 scripts/ 与 tests/ 下所有 JS 文件执行 node --check。跨平台，不依赖 shell glob。
import { readdir } from 'node:fs/promises';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const ROOTS = ['scripts', 'tests'];
const FILE_RE = /\.(mjs|cjs|js)$/;

async function collect(dir) {
  const out = [];
  const entries = await readdir(dir, { withFileTypes: true });
  for (const entry of entries) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory() && entry.name !== 'fixtures' && entry.name !== 'node_modules') {
      out.push(...(await collect(full)));
    } else if (entry.isFile() && FILE_RE.test(entry.name)) {
      out.push(full);
    }
  }
  return out;
}

const files = (await Promise.all(ROOTS.map((dir) => collect(path.join(ROOT, dir))))).flat();
let failures = 0;
for (const file of files) {
  const result = spawnSync(process.execPath, ['--check', file], { encoding: 'utf8' });
  if (result.status !== 0) {
    failures += 1;
    console.error(`✖ ${path.relative(ROOT, file)}`);
    console.error(result.stderr.trim());
  }
}
if (failures) {
  console.error(`syntax check failed: ${failures}/${files.length}`);
  process.exit(1);
}
console.log(`syntax ok: ${files.length} files`);
