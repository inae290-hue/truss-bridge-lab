# AGENTS.md — 구조대 브릿지랩 (트러스 교량 가상 실험)

코딩 에이전트는 작업 전에 이 파일을 읽고 따른다.

## 한 줄 요약
BRIDGE LAB(1~2차시): 모둠이 제한 시간 안에 재료 예산으로 빈 상판 위에 다리를 자유 설계 → 설계 이유 발표 →
선생님 큰 화면에서 모든 모둠 다리에 차(경차→덤프트럭)를 동시에 보내 약한 다리는 무너지고 잘 만든 다리는 버팀 → 결과와 AI 구조대 질문으로 생각 나누기.

## 교육적 원칙
1. 학생 주도: 정해진 도안 없음. 빈 상판에서 시작, 설계 이유("우리 다리의 비밀")를 모둠이 직접 쓰고 발표.
2. 한눈에 이해되는 화면: 단계마다 한 가지만 크게. 처음 보는 사람도 미션·타이머·결과를 바로 알 수 있게.
3. AI 구조대는 정답 위치·숫자를 말하지 않고, 설계 중에는 시험 결과를 미리 알려 주지 않는다 (docs/ai-rescue-spec.md).
4. 계산값(힘·강도·차량 무게)은 비교용 상대값. 바꾸면 tests/vehicles.test.ts의 "약한 다리 < 기본 < 깊은 다리" 순서를 확인.
5. 학생 개인정보 없음 — 모둠 라벨만, 익명 로그인.

## 스택
- Next.js 16 (App Router) + TypeScript + Tailwind v4, npm
- Supabase (ref `bpbkawksafjdbwspyyrp`, 서울): classes(stage·타이머·예산) / groups / bridges(모둠별 다리) / designs(미리 시험 기록) / entries, 모든 테이블 RLS
- Vercel: GitHub 연동 자동 배포
- 테스트: Vitest

## 구조
```
app/page.tsx                 입장 (학급 코드 + 모둠)
app/play/page.tsx            모둠 화면 (단계별: 안내·설계·발표·시험·결과)
app/teacher/page.tsx         선생님 로그인 + 진행 화면
components/teacher/RunView   큰 화면 단계별 진행 (설계 현황, 발표, 다 함께 시험, 시상대)
components/useShowRunner.ts  여러 다리에 같은 차를 동시에 보내는 진행기 (무너짐 애니메이션)
components/TrussView.tsx     다리 그림 (편집, 처짐, 차, 부러진 막대, 무너짐, AI 강조)
lib/solver/                  2D 트러스 직접 강성법 (순수 함수)
lib/bridge.ts                격자·막대 규칙·상판·재료
lib/vehicles.ts              차량 통과 시험, 강도·좌굴, 순위
lib/rescue/                  AI 구조대 연결 규격·스냅샷·임시 규칙 구조대
lib/session.ts               수업 단계·타이머·모둠 다리 폴링
supabase/migrations/         스키마 (변경은 새 파일로만)
docs/ai-rescue-spec.md       AI 구조대 담당자용 규격서
mock-data/ai-rescue/         AI 구조대 모의 데이터
```

## 규칙
- `npm run lint && npm run typecheck && npm test && npm run build` 통과.
- 스키마 변경은 새 마이그레이션 파일로. service role 키는 쓰지 않는다.
- 비밀값 커밋 금지.
- UI 문구는 중학생 눈높이 존댓말, 색만으로 정보를 구분하지 않는다(✓/✕, 글자 함께).

## This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` (resolved from this file's directory; in monorepos the `next` package may not be visible from the repo root) before writing any code. Heed deprecation notices.

This block is written and re-added by `next dev` — verify at `node_modules/next/dist/server/lib/generate-agent-files.js`. Removing it from a diff only re-creates the uncommitted change; committing it with your work keeps the tree clean.

<!-- END:nextjs-agent-rules -->

<!-- BEGIN:nextjs-agent-upgrade -->

## Next.js upgrade reminders

Upgrade reminders emitted by this project's installed Next.js CLI during `next dev` or `next build` are part of the `experimental.agentUpgrade` workflow. Follow these reminders' instructions while respecting user instructions declining upgrades.

<!-- END:nextjs-agent-upgrade -->
