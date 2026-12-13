#!/usr/bin/env bash
# fde-kit 설치: 작업 폴더(기본: 현재 폴더)에 규칙·스킬·훅·문서 틀을 깐다.
#
#   bash fde-kit/install.sh                  # 규칙·스킬·훅·docs만
#   bash fde-kit/install.sh --elapsed 6      # 이미 6분 지났다고 시계 맞추기(로그인 후 설치까지 걸린 시간)
#   bash fde-kit/install.sh --duration 120   # 시험 시간(분), 기본 120
#   bash fde-kit/install.sh --target /path   # 설치 위치
#
# 이미 있는 파일은 덮어쓰지 않는다(README, CLAUDE.md, AGENTS.md, settings.json은 병합).
set -euo pipefail

KIT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
TARGET="$(pwd)"
ELAPSED=0
DURATION=120

while [[ $# -gt 0 ]]; do
  case "$1" in
    --with-template) echo "  --with-template은 없어짐(12-11): 앱은 시험 중 /scaffold로 과제에 맞게 만든다"; shift ;;
    --elapsed) ELAPSED="$2"; shift 2 ;;
    --duration) DURATION="$2"; shift 2 ;;
    --target) TARGET="$(cd "$2" && pwd)"; shift 2 ;;
    -h|--help) sed -n '2,11p' "$0"; exit 0 ;;
    *) echo "알 수 없는 옵션: $1" >&2; exit 1 ;;
  esac
done

if [[ "$TARGET" == "$KIT_DIR"* ]]; then
  echo "키트 폴더 안에는 설치할 수 없음. 작업 폴더에서 실행하거나 --target을 쓸 것." >&2; exit 1
fi

command -v node >/dev/null || { echo "node가 필요함" >&2; exit 1; }
echo "▶ 설치 위치: $TARGET"
cd "$TARGET"

# 1) 스킬·훅·규칙 (.claude/)
# 있는 파일은 건너뛰고 복사
copy_new() { # src_dir dst_dir
  (cd "$1" && find . -type f) | while read -r f; do
    if [[ ! -e "$2/$f" ]]; then mkdir -p "$(dirname "$2/$f")"; cp "$1/$f" "$2/$f"; fi
  done
}
mkdir -p .claude
copy_new "$KIT_DIR/kit/.claude/skills" .claude/skills
copy_new "$KIT_DIR/kit/.claude/hooks" .claude/hooks
copy_new "$KIT_DIR/kit/.claude/agents" .claude/agents
[[ -e .claude/fde-rules.md ]] || cp "$KIT_DIR/kit/.claude/fde-rules.md" .claude/fde-rules.md

# 2) settings.json: 없으면 복사, 있으면 hooks·permissions 병합
KIT_DIR="$KIT_DIR" node - <<'NODE'
const fs = require('fs');
const kit = JSON.parse(fs.readFileSync(process.env.KIT_DIR + '/kit/.claude/settings.json', 'utf8'));
const p = '.claude/settings.json';
if (!fs.existsSync(p)) { fs.writeFileSync(p, JSON.stringify(kit, null, 2) + '\n'); console.log('  settings.json 생성'); process.exit(0); }
const cur = JSON.parse(fs.readFileSync(p, 'utf8'));
cur.hooks ??= {};
for (const [ev, list] of Object.entries(kit.hooks)) {
  cur.hooks[ev] ??= [];
  for (const h of list) {
    const cmd = JSON.stringify(h);
    if (!cur.hooks[ev].some((x) => JSON.stringify(x) === cmd)) cur.hooks[ev].push(h);
  }
}
cur.permissions ??= {};
for (const k of ['allow', 'deny']) cur.permissions[k] = [...new Set([...(cur.permissions[k] || []), ...(kit.permissions[k] || [])])];
fs.writeFileSync(p, JSON.stringify(cur, null, 2) + '\n');
console.log('  settings.json 병합');
NODE

# 3) CLAUDE.md: 규칙 파일을 import 한 줄로 연결
IMPORT_LINE="@.claude/fde-rules.md"
if [[ ! -f CLAUDE.md ]]; then
  printf '# CLAUDE.md\n\n%s\n\n## 이번 과제 메모\n\n- (담당자, 데이터 위치, 실행 포트 등 과제 고유 정보)\n' "$IMPORT_LINE" > CLAUDE.md
  echo "  CLAUDE.md 생성"
elif ! grep -qF "$IMPORT_LINE" CLAUDE.md; then
  printf '\n%s\n' "$IMPORT_LINE" >> CLAUDE.md
  echo "  기존 CLAUDE.md에 규칙 import 추가"
fi

# 4) AGENTS.md (codex)
if [[ ! -f AGENTS.md ]]; then
  cp "$KIT_DIR/kit/AGENTS.md" AGENTS.md; echo "  AGENTS.md 생성"
elif ! grep -q "fde-rules.md" AGENTS.md; then
  printf '\n' >> AGENTS.md; cat "$KIT_DIR/kit/AGENTS.md" >> AGENTS.md; echo "  기존 AGENTS.md에 리뷰어 규칙 추가"
fi

# 5) docs 틀
mkdir -p docs data
for f in PROBLEM.md PLAN.md AGREEMENT.md SPEC.md HANDOFF.md interview.md; do
  [[ -f "docs/$f" ]] || cp "$KIT_DIR/kit/docs/$f" "docs/$f"
done

# 6) 시계: 지금 - elapsed분
node -e "
const start = new Date(Date.now() - Number(process.argv[1]) * 60000).toISOString();
require('fs').writeFileSync('.claude/fde-clock.json', JSON.stringify({ startedAt: start, durationMin: Number(process.argv[2]) }, null, 2));
console.log('  시계 시작:', start, '(' + process.argv[2] + '분)');
" "$ELAPSED" "$DURATION"

# 7) .gitignore
touch .gitignore
for line in "node_modules/" ".venv/" "__pycache__/" ".pytest_cache/" ".env" ".claude/.fde-test-stamp" ".claude/.fde-stop-stamp" ".claude/settings.local.json" "fde-kit/" "fde-kit-main/"; do
  grep -qxF "$line" .gitignore || echo "$line" >> .gitignore
done

# 8) git
if [[ ! -d .git ]]; then git init -q && echo "  git init"; fi
echo
echo "✅ 설치 끝. 다음:"
echo "   1) rm -rf \"$KIT_DIR\"   # 키트 원본 정리(설치된 파일은 남음)"
echo "   2) git add -A && git commit -m \"chore: 작업 환경 세팅(fde-kit)\""
echo "   3) claude 실행 → 담당자 대화는 docs/interview.md에 붙여넣기"
