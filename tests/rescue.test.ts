// AI 구조대 연결: 스냅샷 규격과 임시 구조대 규칙 검증
import { describe, expect, it } from "vitest";
import { DECK_BARS, TEMPLATES, type Bar } from "@/lib/bridge";
import { buildSnapshot } from "@/lib/rescue/snapshot";
import { mockRescue } from "@/lib/rescue/mockRescue";
import { SNAPSHOT_SCHEMA } from "@/lib/rescue/types";

const SQUARE: Bar[] = [...DECK_BARS, ...[1, 2, 3, 4, 5].map((x) => [x, 0, x, 1] as Bar), ...[1, 2, 3, 4].map((x) => [x, 1, x + 1, 1] as Bar), [0, 0, 1, 1], [5, 1, 6, 0]];
const snap = (bars: Bar[], stage: "design" | "result" = "design") =>
  buildSnapshot({ bars, stage, groupLabel: "1모둠", materialBudget: 44, reason: "테스트" });

describe("BridgeSnapshot", () => {
  it("규격 이름과 기본 구조", () => {
    const s = snap(TEMPLATES.pratt.design.bars);
    expect(s.schema).toBe(SNAPSHOT_SCHEMA);
    expect(s.design.elements).toHaveLength(21);
    expect(s.design.elements.filter((e) => e.kind === "deck")).toHaveLength(6);
    expect(s.design.supports.map((x) => x.nodeId)).toEqual(["0,0", "6,0"]);
    expect(s.analysis.status).toBe("stable");
    expect(s.analysis.elements).toHaveLength(21);
    expect(s.analysis.crossing.level).toBeGreaterThan(0);
    // JSON으로 그대로 보낼 수 있어야 함
    expect(() => JSON.parse(JSON.stringify(s))).not.toThrow();
  });
  it("네모 칸(대각선 없는 칸)을 찾아낸다", () => {
    const s = snap(SQUARE);
    expect(s.analysis.status).toBe("unstable");
    expect(s.analysis.openPanels.length).toBe(4);
    expect(s.analysis.crossing.status).toBe("unstable");
  });
  it("무너진 다리는 무너진 막대와 방식을 알려 준다", () => {
    const s = snap(TEMPLATES.pratt.design.bars, "result");
    expect(s.analysis.crossing.status).toBe("collapsed");
    expect(s.analysis.crossing.failure?.elementId).toMatch(/^e\d+$/);
  });
});

describe("임시 AI 구조대", () => {
  const all = [DECK_BARS, SQUARE, TEMPLATES.pratt.design.bars, [...DECK_BARS, [0, 0, 1, 1]] as Bar[]];
  it("메시지는 최대 3개, 숫자(정답·수치)를 말하지 않는다", () => {
    for (const bars of all) {
      for (const stage of ["design", "result"] as const) {
        const m = mockRescue(snap(bars, stage));
        expect(m.length).toBeLessThanOrEqual(3);
        for (const x of m) expect(x.text + x.title).not.toMatch(/[0-9]/);
      }
    }
  });
  it("지시형 정답(~에 놓으세요)을 주지 않는다", () => {
    for (const bars of all) for (const x of mockRescue(snap(bars))) expect(x.text).not.toMatch(/놓으세요|추가하세요|정답/);
  });
  it("흔들리는 네모 칸이 있으면 경고하고 그 막대를 가리킨다", () => {
    const m = mockRescue(snap(SQUARE));
    const w = m.find((x) => x.trigger === "open-panel");
    expect(w?.level).toBe("warning");
    expect(w?.targets?.elementIds?.length).toBeGreaterThan(0);
  });
  it("결과 단계에서는 무너진 막대를 먼저 짚는다", () => {
    const m = mockRescue(snap(TEMPLATES.pratt.design.bars, "result"));
    expect(m[0].trigger).toMatch(/^failure:/);
  });
});

describe("매달린 막대", () => {
  it("한쪽만 붙은 막대가 있어도 다리 전체가 흔들림으로 판정되지 않는다 (계산에서 제외, 경고는 남김)", () => {
    const s = snap([...TEMPLATES.pratt.design.bars, [3, 1, 3, 2], [3, 2, 4, 3]]);
    expect(s.analysis.status).toBe("stable");
    expect(s.analysis.danglingElementIds).toEqual(["e21", "e22"]);
    expect(mockRescue(s).some((m) => m.trigger === "dangling-element")).toBe(true);
  });
});
