// 해석 모듈 검증: 손계산으로 답을 알 수 있는 구조와 비교한다. (EA = 1, P = 1)
import { describe, expect, it } from "vitest";
import { solveTruss } from "@/lib/solver/solve";
import type { TrussModel } from "@/lib/solver/types";
import { runDesign, TEMPLATES, DEFAULT_CONDITIONS, diffDesigns, compareResults } from "@/lib/bridge";

const TOL = 1e-6;
const rel = (a: number, b: number) => Math.abs(a - b) / Math.max(Math.abs(b), 1e-12);

describe("solveTruss — 손계산 비교", () => {
  it("막대 하나 축방향 당김: 늘어난 길이 δ = PL/EA = 1", () => {
    // A(0,0) 핀, B(1,0) 롤러(세로만 고정), B에 오른쪽으로 P=1
    // 손계산: N = 1(인장), δ = N·L/EA = 1·1/1 = 1
    const m: TrussModel = {
      nodes: [{ id: "A", x: 0, y: 0 }, { id: "B", x: 1, y: 0 }],
      members: [{ id: "AB", a: "A", b: "B" }],
      supports: [{ node: "A", type: "pin" }, { node: "B", type: "roller" }],
      loads: [{ node: "B", fx: 1, fy: 0 }],
    };
    const r = solveTruss(m);
    expect(r.stable).toBe(true);
    if (!r.stable) return;
    expect(rel(r.displacements[1].ux, 1)).toBeLessThan(TOL);
    expect(rel(r.memberForces[0].force, 1)).toBeLessThan(TOL);
  });

  it("두 막대 대칭 트러스(양쪽 핀): N = −P/√2, 처짐 δ = √2", () => {
    // A(0,0), B(2,0) 핀, C(1,1)에 아래로 P=1. 막대 길이 √2, 45°
    // 평형: 2N·sin45° = −P → N = −1/√2 (압축)
    // 가상일: δ = Σ N·n·L/EA = 2 × (1/2) × √2 = √2
    const m: TrussModel = {
      nodes: [{ id: "A", x: 0, y: 0 }, { id: "B", x: 2, y: 0 }, { id: "C", x: 1, y: 1 }],
      members: [{ id: "AC", a: "A", b: "C" }, { id: "BC", a: "B", b: "C" }],
      supports: [{ node: "A", type: "pin" }, { node: "B", type: "pin" }],
      loads: [{ node: "C", fx: 0, fy: -1 }],
    };
    const r = solveTruss(m);
    expect(r.stable).toBe(true);
    if (!r.stable) return;
    const C = r.displacements.find((d) => d.node === "C")!;
    expect(rel(-C.uy, Math.SQRT2)).toBeLessThan(TOL);
    expect(Math.abs(C.ux)).toBeLessThan(TOL);
    for (const f of r.memberForces) expect(rel(f.force, -1 / Math.SQRT2)).toBeLessThan(TOL);
  });

  it("단순 지지 삼각 트러스: 빗변 −1/√2, 아래 막대 +1/2, 꼭짓점 처짐 √2 + 1/2", () => {
    // A(0,0) 핀, B(2,0) 롤러, C(1,1)에 아래로 P=1
    // 반력 각 1/2 → 빗변 N = −(1/2)/sin45° = −1/√2, 아래 막대 N = (1/√2)·cos45° = 1/2
    // 가상일: δ = 2 × (1/2) × √2 + (1/4) × 2 = √2 + 1/2
    const m: TrussModel = {
      nodes: [{ id: "A", x: 0, y: 0 }, { id: "B", x: 2, y: 0 }, { id: "C", x: 1, y: 1 }],
      members: [
        { id: "AB", a: "A", b: "B" },
        { id: "AC", a: "A", b: "C" },
        { id: "BC", a: "B", b: "C" },
      ],
      supports: [{ node: "A", type: "pin" }, { node: "B", type: "roller" }],
      loads: [{ node: "C", fx: 0, fy: -1 }],
    };
    const r = solveTruss(m);
    expect(r.stable).toBe(true);
    if (!r.stable) return;
    const C = r.displacements.find((d) => d.node === "C")!;
    expect(rel(-C.uy, Math.SQRT2 + 0.5)).toBeLessThan(TOL);
    const f = Object.fromEntries(r.memberForces.map((x) => [x.member, x.force]));
    expect(rel(f.AB, 0.5)).toBeLessThan(TOL);
    expect(rel(f.AC, -1 / Math.SQRT2)).toBeLessThan(TOL);
    expect(rel(f.BC, -1 / Math.SQRT2)).toBeLessThan(TOL);
    const ry = r.reactions.reduce((s, x) => s + x.ry, 0);
    expect(rel(ry, 1)).toBeLessThan(TOL);
  });
});

describe("solveTruss — 불안정 판정", () => {
  it("대각선 없는 사각형은 막대 수가 부족해 불안정", () => {
    const m: TrussModel = {
      nodes: [
        { id: "A", x: 0, y: 0 }, { id: "B", x: 1, y: 0 },
        { id: "C", x: 1, y: 1 }, { id: "D", x: 0, y: 1 },
      ],
      members: [
        { id: "1", a: "A", b: "B" }, { id: "2", a: "B", b: "C" },
        { id: "3", a: "C", b: "D" }, { id: "4", a: "D", b: "A" },
      ],
      supports: [{ node: "A", type: "pin" }, { node: "B", type: "roller" }],
      loads: [{ node: "C", fx: 0, fy: -1 }],
    };
    const r = solveTruss(m);
    expect(r.stable).toBe(false);
    if (!r.stable) expect(r.reason).toBe("too_few_members");
  });

  it("개수는 충분해도 일직선 세 점은 흔들림(메커니즘)으로 판정", () => {
    // A, B 핀, 가운데 C가 일직선 → C는 위아래로 (미소) 움직일 수 있음
    const m: TrussModel = {
      nodes: [{ id: "A", x: 0, y: 0 }, { id: "B", x: 2, y: 0 }, { id: "C", x: 1, y: 0 }],
      members: [{ id: "AC", a: "A", b: "C" }, { id: "CB", a: "C", b: "B" }],
      supports: [{ node: "A", type: "pin" }, { node: "B", type: "pin" }],
      loads: [{ node: "C", fx: 0, fy: -1 }],
    };
    const r = solveTruss(m);
    expect(r.stable).toBe(false);
    if (!r.stable) expect(r.reason).toBe("mechanism");
  });
});

describe("수업용 기본 도안", () => {
  const conds = [DEFAULT_CONDITIONS, { ...DEFAULT_CONDITIONS, loadCase: "spread" as const }];

  it("모든 기본 도안은 막대 21개이고 안정하며, 반력 합 = 하중 합", () => {
    for (const key of ["pratt", "howe", "oneway"]) {
      const t = TEMPLATES[key];
      expect(t.design.bars.length).toBe(21);
      for (const c of conds) {
        const r = runDesign(t.design, c);
        expect(r.stable).toBe(true);
        if (!r.stable) continue;
        const ry = r.reactions.reduce((s, x) => s + x.ry, 0);
        const rx = r.reactions.reduce((s, x) => s + x.rx, 0);
        expect(rel(ry, 1)).toBeLessThan(TOL);
        expect(Math.abs(rx)).toBeLessThan(TOL);
      }
    }
  });

  it("좌우 대칭 도안에 대칭 하중 → 처짐도 좌우 대칭", () => {
    for (const key of ["pratt", "howe"]) {
      const r = runDesign(TEMPLATES[key].design, DEFAULT_CONDITIONS);
      if (!r.stable) throw new Error("unstable");
      const uy = (x: number, y: number) => r.displacements.find((d) => d.node === `${x},${y}`)!.uy;
      for (let x = 0; x <= 6; x++) expect(Math.abs(uy(x, 0) - uy(6 - x, 0))).toBeLessThan(TOL);
      expect(r.maxDeflection.node).toBe("3,0");
    }
  });

  it("빈 상판(대각선·위 현 없음)은 불안정", () => {
    expect(runDesign(TEMPLATES.open.design, DEFAULT_CONDITIONS).stable).toBe(false);
  });

  it("막대 하나를 옮기면 변경 요소 1개, 두 개를 바꾸면 2개", () => {
    const base = TEMPLATES.pratt.design;
    const moved = { bars: [...base.bars.slice(0, -1), [4, 1, 5, 0] as [number, number, number, number]] };
    expect(diffDesigns(base, moved).changeCount).toBe(1);
    const two = { bars: [...base.bars.slice(0, -2), [3, 1, 4, 0], [4, 1, 5, 0]] as typeof base.bars };
    expect(diffDesigns(base, two).changeCount).toBe(2);
  });

  it("비교: 조건이 다르면 sameConditions=false", () => {
    const a = { result: runDesign(TEMPLATES.pratt.design, conds[0]), conditions: conds[0] };
    const b = { result: runDesign(TEMPLATES.howe.design, conds[1]), conditions: conds[1] };
    expect(compareResults(a, b).sameConditions).toBe(false);
  });
});
