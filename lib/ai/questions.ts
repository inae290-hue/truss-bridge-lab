// AI 질문의 "유형 판단 → 프롬프트 → 응답 검사 → 질문 카드 대체"를 담당한다.
// 판단은 규칙으로 먼저 하고, AI에는 유형 힌트만 준다. AI는 계산하지 않는다.

import type { Comparison } from "@/lib/bridge";

export type QuestionType =
  | "condition_changed" // 조건 변경
  | "misread" // 그림 오독
  | "reason_missing" // 이유 누락
  | "answer_request" // 정답 요구
  | "link_revision" // 수정 의도와 결과 연결
  | "deepen"; // 이유가 있을 때 한 단계 더

export const QUESTION_TYPE_LABEL: Record<QuestionType, string> = {
  condition_changed: "같은 조건인지 확인",
  misread: "그림 다시 읽기",
  reason_missing: "배치와 이유 연결",
  answer_request: "비교할 위치 찾기",
  link_revision: "수정 의도와 결과 연결",
  deepen: "생각 한 걸음 더",
};

const ARRANGEMENT_WORDS = [
  "삼각", "대각", "빗", "막대", "배치", "위치", "세로", "가로", "기둥", "연결",
  "위쪽", "아래", "가운데", "중앙", "양쪽", "끝", "방향", "모양", "구조", "높",
];

/** 학생 문장에서 "X안이 더 처졌다/덜 처졌다" 주장을 찾는다. */
export function claimedMoreDeflected(text: string): "A" | "B" | null {
  const t = text.replace(/\s+/g, " ");
  const more = /(A|B|에이|비)\s*안?\s*[이가은는도의]?[^.!?\n]{0,15}?(더\s*(많이\s*)?(처|내려|휘|쳐|구부)|많이\s*(처|내려|휘))/i;
  const less = /(A|B|에이|비)\s*안?\s*[이가은는도의]?[^.!?\n]{0,15}?(덜\s*(처|내려|휘)|적게\s*(처|내려|휘)|안\s*(처|내려)|튼튼|강)/i;
  const norm = (s: string) => (/^(a|에이)$/i.test(s) ? "A" : "B");
  const m1 = t.match(more);
  if (m1) return norm(m1[1]);
  const m2 = t.match(less);
  if (m2) return norm(m2[1]) === "A" ? "B" : "A";
  return null;
}

export function asksForAnswer(text: string): boolean {
  return /(정답|답\s*(을|좀|알려)|어디에\s*(놓|두)|어떻게\s*해야|알려\s*줘|알려주세요|가르쳐)/.test(text);
}

export function classify(params: {
  text: string;
  comparison: Comparison;
  isRevision: boolean;
}): QuestionType {
  const { text, comparison, isRevision } = params;
  if (!comparison.sameConditions) return "condition_changed";
  if (asksForAnswer(text)) return "answer_request";
  const claim = claimedMoreDeflected(text);
  if (
    claim &&
    comparison.moreDeflected &&
    comparison.moreDeflected !== "same" &&
    claim !== comparison.moreDeflected
  ) {
    return "misread";
  }
  const hasArrangement = ARRANGEMENT_WORDS.some((w) => text.includes(w));
  if (!hasArrangement) return "reason_missing";
  if (isRevision) return "link_revision";
  return "deepen";
}

// ---------------- 질문 카드 (AI가 없거나 실패할 때) ----------------
export const QUESTION_CARDS: Record<QuestionType, string[]> = {
  condition_changed: [
    "두 결과는 같은 조건에서 나온 것인가요? 무엇이 달랐나요?",
    "무게를 놓은 방법이 두 실험에서 같았는지 확인해 볼까요?",
  ],
  misread: [
    "두 그림에서 가장 많이 내려간 지점을 각각 짚어 보면 어디인가요?",
    "점선(원래 모양)과 실선(처진 모양)의 차이가 더 큰 쪽은 어느 그림인가요?",
    "비교 막대에서 더 긴 쪽은 어느 설계인가요?",
  ],
  reason_missing: [
    "어떤 막대 배치가 처짐을 줄였다고 생각하나요?",
    "두 설계에서 막대가 다르게 놓인 곳은 어디인가요?",
    "덜 처진 설계에는 삼각형이 어디에 있나요?",
  ],
  answer_request: [
    "두 그림에서 가장 많이 내려간 곳을 먼저 비교해 볼까요? 그곳 주변의 막대는 어떻게 놓여 있나요?",
    "처짐이 가장 큰 곳 근처에서 두 설계의 막대가 어떻게 다른가요?",
  ],
  link_revision: [
    "바꾸기 전에 예상한 효과와 실제 결과는 같았나요, 달랐나요?",
    "바꾼 막대 하나가 처짐에 어떤 영향을 준 것 같나요?",
  ],
  deepen: [
    "그 배치가 처짐을 줄인다면, 막대가 받는 힘은 어떻게 나뉘었을까요?",
    "삼각형이 아닌 사각형으로 두면 그 부분은 어떻게 될 것 같나요?",
  ],
};

export function pickCard(type: QuestionType, seed = Date.now()): string {
  const list = QUESTION_CARDS[type];
  return list[Math.abs(seed) % list.length];
}

// ---------------- AI 응답 검사 (가드레일) ----------------
export function checkQuestion(q: string): { ok: true; text: string } | { ok: false; why: string } {
  const text = q.trim().replace(/^["'“”]+|["'“”]+$/g, "").trim();
  if (!text) return { ok: false, why: "empty" };
  if (text.length > 140) return { ok: false, why: "too_long" };
  if (/[0-9０-９]/.test(text)) return { ok: false, why: "number" };
  if ((text.match(/[?？]/g) ?? []).length !== 1) return { ok: false, why: "question_count" };
  if (!/[?？]$/.test(text)) return { ok: false, why: "not_question" };
  if (/(정답|하세요|해\s*보세요|놓으세요|놓으면\s*(돼|됩)|추가하세요|바꾸세요|바꿔\s*보세요|넣으세요|빼세요)/.test(text)) {
    return { ok: false, why: "directive" };
  }
  return { ok: true, text };
}

// ---------------- 프롬프트 ----------------
export function buildSystemPrompt(teacherRules: string): string {
  return `너는 중학교 2학년 기술 수업에서 트러스 교량 가상 실험을 돕는 질문 도우미다.
학생 모둠이 두 설계(A안, B안)의 처짐 결과를 보고 먼저 해석을 썼다. 너의 역할은 학생이 스스로 결과를 다시 보고 생각하도록 질문 하나를 하는 것이다.

[교사가 정한 기준 — 반드시 지킨다]
${teacherRules}

[형식]
- 한국어 존댓말, 중학생이 이해하는 쉬운 말
- 질문 1개, 한두 문장, 물음표는 마지막에 하나만
- 숫자, 계산값, 정답 도안, "~하세요" 같은 지시를 쓰지 않는다
- 가능하면 학생이 쓴 표현을 따옴표 없이 그대로 가져와 묻는다
- 질문 문장만 출력한다 (설명, 인사, 따옴표 없이)`;
}

export function buildUserPrompt(p: {
  type: QuestionType;
  studentText: string;
  comparisonSummary: string;
  previousQuestions: string[];
}): string {
  const guide: Record<QuestionType, string> = {
    condition_changed: "두 결과의 조건이 다르다. 같은 조건에서 비교했는지 묻는다.",
    misread: "학생이 어느 쪽이 더 처졌는지를 실제 결과와 반대로 읽었다. 정답을 말하지 말고, 두 그림에서 가장 많이 내려간 곳을 다시 짚어 보게 묻는다.",
    reason_missing: "학생이 결과만 쓰고 막대 배치와 이유를 쓰지 않았다. 어떤 배치가 차이를 만들었는지 묻는다.",
    answer_request: "학생이 정답을 요구했다. 답 대신 비교할 위치(가장 많이 내려간 곳 주변)를 되묻는다.",
    link_revision: "학생이 설계를 수정하고 재실험했다. 수정 의도(예상)와 실제 결과의 연결을 묻는다.",
    deepen: "학생이 배치와 이유를 썼다. 그 이유를 한 단계 더 생각하게 하는 질문을 한다(예: 삼각형, 힘의 전달).",
  };
  return `[질문 유형] ${guide[p.type]}
[실험 결과 요약 — 학생에게 숫자로 말하지 말 것] ${p.comparisonSummary}
[학생이 먼저 쓴 해석] ${p.studentText}
[이미 한 질문 — 반복하지 말 것] ${p.previousQuestions.length ? p.previousQuestions.join(" / ") : "없음"}`;
}
