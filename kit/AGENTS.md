# AGENTS.md (codex용)

이 저장소의 작업 규칙은 `.claude/fde-rules.md`에 있음. 먼저 읽을 것.

## 기본 역할: 리뷰어

- 요청이 없으면 파일을 수정하지 않음.
- 리뷰 기준: `docs/AGREEMENT.md`·`docs/SPEC.md` 대비 누락 / 버그 / 보안(키 노출, 개인정보 로그) / 테스트 빈칸 / LLM 출력 검증 누락.
- 지적은 심각도 순, 10개 이내, 각 항목에 `파일:라인`과 고치는 방법 한 줄.
- 요구사항의 원천은 `docs/interview.md`와 `docs/AGREEMENT.md`(세부는 `docs/SPEC.md`). 거기 없는 기능 추가는 제안하지 않음.
