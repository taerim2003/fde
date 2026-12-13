// UserPromptSubmit 훅: 매 프롬프트마다 경과 시간과 단계 예산을 컨텍스트에 넣는다.
import fs from 'node:fs';
import path from 'node:path';
import { readStdinJSON, ensureClock, timeInfo, stateStage, PHASE_ORDER, PROJECT_DIR } from './lib.mjs';

await readStdinJSON();
const t = timeInfo(ensureClock());
if (!t) process.exit(0);

const stage = stateStage();
const parts = [
  `[시계] 경과 ${t.elapsed}분 / 남은 ${Math.max(t.remaining, 0)}분`,
  `예산상 단계: ${t.phase.name}(${t.phase.start}~${t.phase.end}분)`,
];
if (stage) parts.push(`HANDOFF.md 단계: ${stage}`);

const budgetIdx = PHASE_ORDER.indexOf(t.phase.name);
const stageIdx = stage ? PHASE_ORDER.findIndex((p) => stage.startsWith(p)) : -1;
const lines = [parts.join(' · ')];
// 근본 맥락: 문제 정의서의 한 줄 요약이 채워져 있으면 매번 붙인다(긴 작업 중 "누구의 어떤 문제인가"를 잊지 않게)
try {
  const prob = fs.readFileSync(path.join(PROJECT_DIR, 'docs', 'PROBLEM.md'), 'utf8');
  const sec = prob.split(/^## 1\. 한 줄 요약/m)[1]?.split(/^## /m)[0] || '';
  const line = sec.split('\n').map((l) => l.replace(/^>\s*|\*\*/g, '').trim()).find((l) => l && !l.startsWith('-') && !l.includes('[대상]'));
  if (line) lines.push(`[과제] ${line.slice(0, 200)}`);
} catch {}
if (stageIdx >= 0 && stageIdx < budgetIdx && !(stageIdx === 0 && budgetIdx === 1)) lines.push(`예산보다 늦음(HANDOFF 단계 ${stage}, 시간상 ${t.phase.name} 구간). 사용자에게 한 줄로 알리기만 하고 서두르지 말 것. 범위는 사용자가 정함. 단계가 실제로 끝났는데 wrap을 안 한 거라면 wrap 할지 물을 것.`);
if (t.over) lines.push('⏰ 시간 초과. 새 작업 금지, 즉시 커밋하고 제출하라고 사용자에게 알릴 것.');
else if (t.featureFreeze) lines.push('🧊 기능 추가 금지 구간. 검증·인계만(버그 수정은 됨).');

console.log(lines.join('\n'));
