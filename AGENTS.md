# AGENTS.md — 구조대 브릿지랩 (트러스 교량 가상 실험)

코딩 에이전트는 작업 전에 이 파일을 읽고 따른다.

## 한 줄 요약
중학교 2학년 기술 「건설기술」에서 스파게티 트러스 교량 제작을 대신하는 웹앱.
격자 설계 → 검증된 2D 해석으로 처짐 비교 → 학생이 먼저 해석을 씀 → AI가 한 번에 한 질문 → 학생이 자료로 수용·보류·거부 → 한 요소만 수정해 재실험.
핵심 가치는 결과 표시가 아니라 **사고 흐름(예상 → 관찰 → 해석 → 질문 → 판단 → 수정) 기록**이다.

## 교육적 원칙 (기능보다 우선)
1. 먼저 쓰고, AI는 나중에 — 해석을 쓰기 전에는 AI 질문 버튼이 잠긴다. 수정 전에는 "바꿀 위치와 예상 효과"를 쓴다.
2. AI는 정답·수치·지시를 주지 않는다. 한 번에 질문 하나. (`lib/ai/questions.ts`의 `checkQuestion`이 강제)
3. 학생 표현을 근거로 묻고, 정답을 요구하면 비교할 위치를 되묻는다.
4. 같은 조건·같은 배율 비교 (`displayScale`은 기준 도안 기준 고정 배율).
5. 변인 통제 — 바꾼 요소가 2개 이상이면 경고 (`diffDesigns`).
6. 수치보다 그림 — 처짐 지수는 교사가 켰을 때만. 막대 힘은 학생에게 숫자로 보이지 않고 "부러진 막대 ✕"로만 보인다.
   차량 무게·강도·처짐 한계는 비교용 상대값이다. 바꾸면 `tests/vehicles.test.ts`의 기본 도안 단계도 함께 확인한다.
7. 가상 실험의 한계를 정리 화면에 명시.
8. AI 제안 수용 여부는 평가하지 않는다.
9. 학생 개인정보 없음 — 모둠 라벨만, 익명 로그인.

## 스택
- Next.js 16 (App Router, Cache Components 켜짐) + TypeScript + Tailwind v4, 패키지 매니저 npm
- Supabase (프로젝트 ref `bpbkawksafjdbwspyyrp`, 서울 리전): Postgres + Auth(교사 이메일 / 모둠 익명) + RLS
- Vercel: GitHub 연동 자동 배포 (main → Production, PR → Preview)
- AI: Vercel AI Gateway (`ai` 패키지, 모델은 환경변수 `AI_GATEWAY_MODEL`), Vercel에서는 OIDC로 인증
- 테스트: Vitest

## 구조
```
app/page.tsx              모둠 입장 (학급 코드 + 모둠)
app/lab/page.tsx          학생 실험실 (도입 / 설계·실험 / 비교·AI 질문 / 정리 / 생각 흐름)
app/teacher/page.tsx      교사: 학급·AI 설정·모둠 현황·도움 필요 표시·사고 흐름
app/api/ai/question       AI 질문 1개 생성 (학생 토큰으로 DB 접속 → RLS 적용)
components/               TrussView(설계·처짐 그림), CompareBars, ThinkingTimeline, lab/*
lib/solver/               2D 트러스 직접 강성법 (순수 함수, UI·DB 의존 금지)
lib/bridge.ts             격자 설계 ↔ 해석 모델, 기본 도안, 비교, 변경 요소
lib/vehicles.ts           차량 통과 시험(영향선·중첩, 인장/좌굴 강도, 처짐 한계), 모둠 순위 기준
lib/ai/questions.ts       질문 유형 분류, 가드레일, 질문 카드, 프롬프트
supabase/migrations/      스키마 (변경은 새 파일로만)
tests/                    해석 검증(손계산 비교), 질문 분류·가드레일
```

## 규칙
- `npm run lint && npm run typecheck && npm test && npm run build`가 통과해야 한다.
- 해석 모듈을 고치면 손계산 비교 테스트를 함께 추가한다.
- 스키마 변경은 `supabase/migrations/`에 새 SQL 파일로. 모든 테이블 RLS 필수. service role 키는 쓰지 않는다.
- 비밀값은 커밋 금지 (`.env.local`, Vercel 환경변수만).
- UI 문구는 중학생 눈높이 존댓말. 색만으로 정보를 구분하지 않는다.

<!-- BEGIN:nextjs-agent-rules -->

## This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` (resolved from this file's directory; in monorepos the `next` package may not be visible from the repo root) before writing any code. Heed deprecation notices.

This block is written and re-added by `next dev` — verify at `node_modules/next/dist/server/lib/generate-agent-files.js`. Removing it from a diff only re-creates the uncommitted change; committing it with your work keeps the tree clean.

<!-- END:nextjs-agent-rules -->

<!-- BEGIN:nextjs-agent-upgrade -->

## Next.js upgrade reminders

Upgrade reminders emitted by this project's installed Next.js CLI during `next dev` or `next build` are part of the `experimental.agentUpgrade` workflow. Follow these reminders' instructions while respecting user instructions declining upgrades.

<!-- END:nextjs-agent-upgrade -->
