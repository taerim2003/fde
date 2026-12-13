// fde-kit 훅 공용 함수. 외부 의존성 없음(node 내장 모듈만).
import fs from 'node:fs';
import path from 'node:path';
import { execSync } from 'node:child_process';

export const PROJECT_DIR = process.env.CLAUDE_PROJECT_DIR || process.cwd();
export const CLOCK_FILE = path.join(PROJECT_DIR, '.claude', 'fde-clock.json');
export const STATE_FILE = path.join(PROJECT_DIR, 'docs', 'HANDOFF.md');

// 기본 2시간 기준 단계표(분). durationMin이 다르면 비율로 늘이거나 줄임.
const PHASES = [
  { name: '세팅', end: 5 },
  { name: '발굴', end: 40 },
  { name: '뼈대', end: 50 },
  { name: 'v0', end: 72 },
  { name: '점검', end: 82 },
  { name: 'v1', end: 98 },
  { name: '검증', end: 112 },
  { name: '인계', end: 120 },
];

export async function readStdinJSON() {
  let data = '';
  for await (const chunk of process.stdin) data += chunk;
  try { return data ? JSON.parse(data) : {}; } catch { return {}; }
}

export function readClock() {
  try { return JSON.parse(fs.readFileSync(CLOCK_FILE, 'utf8')); } catch { return null; }
}

export function ensureClock() {
  let clock = readClock();
  if (!clock) {
    clock = { startedAt: new Date().toISOString(), durationMin: 120, note: '설치 시각을 몰라 첫 세션 시작 시각으로 잡음' };
    fs.mkdirSync(path.dirname(CLOCK_FILE), { recursive: true });
    fs.writeFileSync(CLOCK_FILE, JSON.stringify(clock, null, 2));
  }
  return clock;
}

export function timeInfo(clock = readClock(), now = Date.now()) {
  if (!clock) return null;
  const duration = clock.durationMin || 120;
  const elapsed = Math.floor((now - Date.parse(clock.startedAt)) / 60000);
  const scale = duration / 120;
  let start = 0;
  let phase = null;
  for (const p of PHASES) {
    const end = Math.round(p.end * scale);
    if (elapsed < end) { phase = { name: p.name, start, end }; break; }
    start = end;
  }
  if (!phase) phase = { name: '인계', start: Math.round(112 * scale), end: duration };
  return {
    elapsed,
    remaining: duration - elapsed,
    duration,
    phase,
    featureFreeze: elapsed >= Math.round(98 * scale),
    over: elapsed >= duration,
  };
}

export function stateStage() {
  try {
    const text = fs.readFileSync(STATE_FILE, 'utf8');
    const m = text.match(/현재 단계:\s*(.+)/);
    return m ? m[1].trim() : null;
  } catch { return null; }
}

export function minutesSince(file) {
  try { return (Date.now() - fs.statSync(file).mtimeMs) / 60000; } catch { return Infinity; }
}

export function git(cmd) {
  try { return execSync(`git ${cmd}`, { cwd: PROJECT_DIR, stdio: ['ignore', 'pipe', 'ignore'] }).toString().trim(); }
  catch { return null; }
}

export const PHASE_ORDER = PHASES.map((p) => p.name);
