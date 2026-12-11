// 차량 통과 시험 검증
import { describe, expect, it } from "vitest";
import { TEMPLATES, toModel, DEFAULT_CONDITIONS, pointKey, type Bar } from "@/lib/bridge";
import { solveTruss } from "@/lib/solver/solve";
import {
  BUCKLING_K,
  TENSION_LIMIT,
  VEHICLES,
  compareRank,
  deckWeights,
  memberCapacity,
  prepareCrossing,
  runCrossing,
  snapshotAt,
} from "@/lib/vehicles";

const P = TEMPLATES.pratt.design.bars;
const tall: Bar[] = [...P, [2, 1, 3, 2], [3, 2, 4, 1], [3, 1, 3, 2]];
const two: Bar[] = [...P, [1, 1, 2, 2], [2, 2, 3, 2], [3, 2, 4, 2], [4, 2, 5, 1], [2, 1, 2, 2], [3, 1, 3, 2], [4, 1, 4, 2]];

describe("바퀴 무게 나누기", () => {
  it("상판 위 바퀴의 무게 합 = 차 무게 (차 전체가 다리 위일 때)", () => {
    for (const v of VEHICLES) {
      const w = deckWeights(v, 3.2);
      expect(w.reduce((a, b) => a + b, 0)).toBeCloseTo(v.weight, 10);
    }
  });
  it("바퀴가 두 점 사이 30% 지점이면 7:3으로 나뉜다", () => {
    const one = { id: "t", name: "t", weight: 1, length: 0.1, axles: [{ offset: 0, share: 1 }] };
    const w = deckWeights(one, 2.3);
    expect(w[2]).toBeCloseTo(0.7, 10);
    expect(w[3]).toBeCloseTo(0.3, 10);
  });
  it("다리 밖 바퀴는 싣지 않는다", () => {
    const w = deckWeights(VEHICLES[3], 0.2); // 버스 뒷바퀴는 아직 다리 밖
    expect(w.reduce((a, b) => a + b, 0)).toBeCloseTo(VEHICLES[3].weight * VEHICLES[3].axles[0].share, 10);
  });
});

describe("중첩 원리: 영향선으로 더한 값 = 직접 다시 푼 값", () => {
  it("버스가 x=3.4에 있을 때 변위·막대 힘이 직접 해석과 1e-9 이내로 같다", () => {
    const setup = prepareCrossing({ bars: P });
    if (!setup.stable) throw new Error("unstable");
    const v = VEHICLES[3];
    const snap = snapshotAt(setup.inf, v, 3.4);
    const w = deckWeights(v, 3.4);
    const loads = w.map((wi, x) => ({ node: pointKey(x, 0), fx: 0, fy: -wi })).filter((l) => l.fy !== 0);
    const direct = solveTruss({ ...toModel({ bars: P }, DEFAULT_CONDITIONS), loads });
    if (!direct.stable) throw new Error("unstable");
    direct.displacements.forEach((d, k) => {
      expect(Math.abs(snap.uy[k] - d.uy)).toBeLessThan(1e-9);
      expect(Math.abs(snap.ux[k] - d.ux)).toBeLessThan(1e-9);
    });
    direct.memberForces.forEach((f, k) => expect(Math.abs(snap.force[k] - f.force)).toBeLessThan(1e-9));
  });
});

describe("막대 강도", () => {
  it("당기는 막대는 길이와 상관없이 같은 한계", () => {
    expect(memberCapacity(1, 1)).toBe(TENSION_LIMIT);
    expect(memberCapacity(Math.SQRT2, 1)).toBe(TENSION_LIMIT);
  });
  it("누르는 막대는 길수록 약하다 (한계 ∝ 1/L²)", () => {
    expect(memberCapacity(Math.SQRT2, -1)).toBeCloseTo(BUCKLING_K / 2, 10);
    expect(memberCapacity(Math.SQRT2, -1)).toBeLessThan(memberCapacity(1, -1));
  });
});

describe("차량 통과 결과", () => {
  it("무거운 차일수록 더 많이 처진다 (선형)", () => {
    const r = runCrossing({ bars: P });
    for (let i = 1; i < r.vehicles.length; i++) {
      expect(r.vehicles[i].maxDeflection).toBeGreaterThan(r.vehicles[i - 1].maxDeflection);
    }
  });
  it("통과 단계는 앞에서부터 연속으로 센다", () => {
    const r = runCrossing({ bars: P });
    const firstFail = r.vehicles.findIndex((v) => !v.passed);
    expect(r.level).toBe(firstFail === -1 ? VEHICLES.length : firstFail);
  });
  it("기본 도안은 버스까지, 가운데를 높인 다리는 트럭까지, 2층 다리는 덤프트럭까지 통과", () => {
    expect(runCrossing({ bars: P }).level).toBe(4);
    expect(runCrossing({ bars: TEMPLATES.howe.design.bars }).level).toBe(4);
    expect(runCrossing({ bars: tall }).level).toBe(5);
    expect(runCrossing({ bars: two }).level).toBe(6);
  });
  it("흔들리는 다리는 아무 차도 못 지나간다", () => {
    const r = runCrossing(TEMPLATES.open.design);
    expect(r.stable).toBe(false);
    expect(r.level).toBe(0);
  });
});

describe("모둠 비교 순위", () => {
  it("① 더 무거운 차 ② 덜 처짐 ③ 막대가 적음 순서", () => {
    const a = { level: 5, refDeflection: 20, members: 21 };
    const b = { level: 4, refDeflection: 10, members: 15 };
    const c = { level: 5, refDeflection: 18, members: 24 };
    const d = { level: 5, refDeflection: 18, members: 21 };
    const sorted = [a, b, c, d].sort(compareRank);
    expect(sorted).toEqual([d, c, a, b]);
  });
  it("기본 도안끼리는 같은 단계라 덜 처지는 도안 가가 도안 나보다 앞선다", () => {
    const ra = runCrossing({ bars: P });
    const rb = runCrossing({ bars: TEMPLATES.howe.design.bars });
    const ka = { level: ra.level, refDeflection: ra.refDeflection, members: P.length };
    const kb = { level: rb.level, refDeflection: rb.refDeflection, members: P.length };
    expect(compareRank(ka, kb)).toBeLessThan(0);
  });
});
