// Stop 훅: wrap을 잊지 않게 가끔 한 줄 상기시킨다(커밋은 정해진 시점에 Claude가 바로 하므로 여기서 다루지 않음).
//  - HANDOFF.md가 25분 넘게 안 바뀌었으면 → "wrap 할까요?" 묻기(현재 단계 줄은 wrap만 바꿈)
// 붙잡는 건 10분에 한 번까지(.claude/.fde-stop-stamp). stop_hook_active면 그냥 보내서 무한 루프를 막는다.
import fs from 'node:fs';
import path from 'node:path';
import { readStdinJSON, readClock, timeInfo, minutesSince, STATE_FILE, PROJECT_DIR } from './lib.mjs';

const input = await readStdinJSON();
if (input?.stop_hook_active) process.exit(0);

const t = timeInfo(readClock());
if (!t || t.elapsed < 10) process.exit(0);

const stamp = path.join(PROJECT_DIR, '.claude', '.fde-stop-stamp');
if (minutesSince(stamp) < 10 && !t.over) process.exit(0);

const reasons = [];

const stateAge = minutesSince(STATE_FILE);
if (stateAge > 25) {
  reasons.push(`docs/HANDOFF.md가 ${Number.isFinite(stateAge) ? Math.round(stateAge) + '분' : '한 번도'} 갱신되지 않음. 지금 단계가 끝난 것 같으면 답 끝에 "이 단계 끝난 것 같은데 wrap 할까요?" 한 줄만 물을 것. HANDOFF의 현재 단계 줄은 직접 고치지 말 것(wrap이 바꿈). 단계가 안 끝났으면 무시.`);
}

if (t.over) reasons.push('시간 초과. 사용자에게 즉시 제출하라고 알릴 것.');

if (reasons.length) {
  try { fs.mkdirSync(path.dirname(stamp), { recursive: true }); fs.writeFileSync(stamp, String(Date.now())); } catch {}
  console.log(JSON.stringify({ decision: 'block', reason: `[fde-kit] ${reasons.join(' / ')}` }));
}
process.exit(0);
