import { describe, expect, it } from "vitest";
import { checkQuestion, claimedMoreDeflected, classify } from "@/lib/ai/questions";
import type { Comparison } from "@/lib/bridge";

const cmp = (over: Partial<Comparison> = {}): Comparison => ({
  sameConditions: true,
  bothStable: true,
  moreDeflected: "B",
  ratio: 1.3,
  maxPointA: "3,0",
  maxPointB: "3,0",
  ...over,
});

describe("학생 주장 읽기", () => {
  it.each([
    ["A안이 더 처졌다", "A"],
    ["B가 더 많이 내려갔어요", "B"],
    ["A안이 덜 처졌다", "B"],
    ["비안이 튼튼해 보임", "A"],
    ["잘 모르겠다", null],
  ])("%s → %s", (t, want) => expect(claimedMoreDeflected(t)).toBe(want));
});

describe("질문 유형 분류", () => {
  it("조건이 다르면 조건 확인이 먼저", () => {
    expect(classify({ text: "A안이 더 처졌다", comparison: cmp({ sameConditions: false }), isRevision: false })).toBe("condition_changed");
  });
  it("실제(B가 더 처짐)와 반대로 읽으면 그림 오독", () => {
    expect(classify({ text: "A안이 더 처졌다", comparison: cmp(), isRevision: false })).toBe("misread");
  });
  it("결과만 쓰고 배치 언급이 없으면 이유 누락", () => {
    expect(classify({ text: "A안이 좋다", comparison: cmp(), isRevision: false })).toBe("reason_missing");
  });
  it("정답을 물으면 비교 위치 되묻기", () => {
    expect(classify({ text: "정답 알려줘", comparison: cmp(), isRevision: false })).toBe("answer_request");
  });
  it("배치 이유가 있고 수정 후면 수정 의도 연결", () => {
    expect(classify({ text: "B안이 더 처졌다. 가운데 대각선 방향 때문인 것 같다", comparison: cmp(), isRevision: true })).toBe("link_revision");
  });
});

describe("AI 응답 가드레일", () => {
  it("좋은 질문은 통과", () => {
    expect(checkQuestion("두 그림에서 가장 많이 내려간 지점을 각각 짚어 보면 어디인가요?").ok).toBe(true);
  });
  it.each([
    "정답은 B안입니다. 3번 절점에 막대를 놓으세요.",
    "처짐이 1.4배 차이 나는 이유는 무엇일까요?",
    "어디가 내려갔나요? 왜 그럴까요?",
    "가운데에 대각선을 추가하세요.",
    "삼각형이 중요합니다.",
  ])("차단: %s", (q) => expect(checkQuestion(q).ok).toBe(false));
});
