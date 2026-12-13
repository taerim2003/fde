// SessionStart 훅: 시계를 준비하고 인계 문서를 컨텍스트에 넣는다.
// 처음 시작(startup)이면 HANDOFF.md 앞부분만, /clear·압축·재개 뒤면 전체와 "받는 쪽 확인" 지시까지 넣는다.
import fs from 'node:fs';
import { readStdinJSON, ensureClock, timeInfo, STATE_FILE } from './lib.mjs';

const input = await readStdinJSON();
const source = input?.source || 'startup';
const t = timeInfo(ensureClock());

let handoff = '';
try { handoff = fs.readFileSync(STATE_FILE, 'utf8'); } catch {}
// 새 터미널에서 claude를 새로 연 경우(startup)도, 이미 세팅 단계를 지났으면 이어받기로 본다
const stageLine = (handoff.match(/현재 단계:\s*(.+)/) || [])[1] || '';
const resumed = source !== 'startup' || (handoff && !stageLine.trim().startsWith('세팅'));

const out = [
  'fde-kit 활성. 상비 규칙은 .claude/fde-rules.md, 절차는 스킬(discovery, /scaffold, /session-wrap, /walkthrough, /verify, /handoff, 선택: /grill. 순서: 세팅 → 발굴 → 뼈대 → v0 → 점검 → v1 → 검증 → 인계). 단계는 사용자가 /session-wrap을 쳐야 끝남. 판단 지점에서는 묻고 멈출 것.',
  t ? `[시계] 경과 ${t.elapsed}분 / 남은 ${Math.max(t.remaining, 0)}분 · 예산상 단계: ${t.phase.name}` : '',
];

if (!handoff) {
  out.push('docs/HANDOFF.md 없음.');
} else if (resumed) {
  out.push(
    `세션이 ${source === 'startup' ? '새로 열림(진행 중인 작업)' : source + '로 다시 시작됨'}. 아래 docs/HANDOFF.md 맨 끝의 "받는 쪽 확인" 절차를 먼저 수행하고, 3줄 되짚기를 사용자에게 보여준 뒤 작업을 이어갈 것.`,
    `--- docs/HANDOFF.md ---\n${handoff.slice(0, 6000)}`,
  );
} else {
  out.push(`--- docs/HANDOFF.md (앞부분) ---\n${handoff.split('\n').slice(0, 12).join('\n')}`);
}

console.log(out.filter(Boolean).join('\n'));
