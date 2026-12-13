// PostToolUse 훅(Edit|Write|MultiEdit): 코드 파일을 고치면 가장 가까운 프로젝트의 테스트를 mock 모드로 돌린다.
//  - Python: requirements.txt / pyproject.toml / pytest.ini 가 있는 폴더 → pytest (그 폴더의 .venv가 있으면 그 python)
//  - Node:   package.json의 test 스크립트 → npm test
// 실패하면 exit 2 + stderr로 Claude에게 결과를 돌려준다. 통과하면 조용히 끝낸다.
import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { readStdinJSON, PROJECT_DIR } from './lib.mjs';

const WIN = process.platform === 'win32';
const input = await readStdinJSON();
const file = input?.tool_input?.file_path;
if (!file || !/\.(py|m?js|cjs|ts|json|toml|ini|cfg)$/.test(file) || /node_modules|\.venv|__pycache__/.test(file)) process.exit(0);

const root = path.resolve(PROJECT_DIR);
const exists = (d, f) => fs.existsSync(path.join(d, f));
let dir = path.dirname(path.resolve(file));
let proj = null;
while (dir.startsWith(root)) {
  if (['pytest.ini', 'pyproject.toml', 'requirements.txt', 'setup.cfg'].some((f) => exists(dir, f))) { proj = { dir, kind: 'py' }; break; }
  if (exists(dir, 'package.json')) { proj = { dir, kind: 'node' }; break; }
  const up = path.dirname(dir);
  if (up === dir) break;
  dir = up;
}
if (!proj) process.exit(0);

let cmd;
let args;
if (proj.kind === 'py') {
  const hasTests = exists(proj.dir, 'tests') || exists(proj.dir, 'test') || fs.readdirSync(proj.dir).some((f) => /^test_.*\.py$/.test(f));
  if (!hasTests) process.exit(0);
  const venvPy = [path.join(proj.dir, '.venv', 'bin', 'python'), path.join(proj.dir, '.venv', 'Scripts', 'python.exe')].find((p) => fs.existsSync(p));
  cmd = venvPy || (WIN ? 'python' : 'python3');
  args = ['-m', 'pytest', '-q', '-x', '--no-header'];
} else {
  if (!exists(proj.dir, 'node_modules')) process.exit(0);
  let pkg;
  try { pkg = JSON.parse(fs.readFileSync(path.join(proj.dir, 'package.json'), 'utf8')); } catch { process.exit(0); }
  const t = pkg?.scripts?.test;
  if (!t || t.includes('no test specified')) process.exit(0);
  cmd = WIN ? 'npm.cmd' : 'npm';
  args = ['test', '--silent'];
}

// 연속 편집 중 과도한 실행 방지: 10초 안에 다시 부르면 건너뜀
const stamp = path.join(PROJECT_DIR, '.claude', '.fde-test-stamp');
try { if (Date.now() - fs.statSync(stamp).mtimeMs < 10_000) process.exit(0); } catch {}
fs.mkdirSync(path.dirname(stamp), { recursive: true });
fs.writeFileSync(stamp, String(Date.now()));

const res = spawnSync(cmd, args, {
  cwd: proj.dir,
  env: { ...process.env, LLM_PROVIDER: 'mock', NODE_ENV: 'test', PYTHONDONTWRITEBYTECODE: '1' },
  encoding: 'utf8',
  timeout: 90_000,
  shell: WIN && proj.kind === 'node',
});

// pytest 종료 코드 5 = 수집된 테스트 없음 → 실패로 보지 않음
if (res.status === 0 || (proj.kind === 'py' && res.status === 5)) process.exit(0);

const lines = `${res.stdout || ''}\n${res.stderr || ''}`.split('\n');
let picked;
if (proj.kind === 'py') {
  // pytest: FAILED 요약 줄과 마지막 요약, 첫 실패의 단언 부분
  const failedIdx = lines.findIndex((l) => /^_{3,} .* _{3,}$/.test(l));
  picked = [...(failedIdx >= 0 ? lines.slice(failedIdx, failedIdx + 25) : []), ...lines.filter((l) => /^(FAILED|ERROR) |\d+ (failed|passed|error)/.test(l))];
} else {
  picked = [];
  lines.forEach((l, i) => { if (/^\s*not ok/.test(l) && !/# SKIP|# TODO/.test(l)) picked.push(...lines.slice(i, i + 18), ''); });
  picked.push(...lines.filter((l) => /^# (tests|pass|fail)/.test(l)));
}
const tail = (picked.length ? picked : lines.slice(-40)).join('\n').slice(0, 4000);
const why = res.error?.code === 'ETIMEDOUT' ? '테스트가 90초 안에 끝나지 않음' : res.error ? `실행 실패: ${res.error.message}` : `종료 코드 ${res.status}`;
console.error(`[run-tests] ${path.relative(root, proj.dir) || '.'}에서 테스트 실패(${why}). 방금 수정과 관련 있는지 보고 고칠 것. 테스트 기대값을 결과에 맞춰 바꾸지 말 것.\n${tail}`);
process.exit(2);
