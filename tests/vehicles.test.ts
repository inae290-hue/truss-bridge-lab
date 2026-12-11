// 차량 통과 시험 검증 (자유 설계 버전)
import { describe, expect, it } from "vitest";
import {
  DECK_BARS,
  TEMPLATES,
  isAllowedBar,
  isDeckBar,
  materialUsed,
  toModel,
  DEFAULT_CONDITIONS,
  pointKey,
  type Bar,
} from "@/lib/bridge";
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
const lv = (y: number) => [0, 1, 2, 3, 4, 5].map((x) => [x, y, x + 1, y] as Bar);
const vt = (y: number) => [0, 1, 2, 3, 4, 5, 6].map((x) => [x, y, x, y + 1] as Bar);
const dg = (y: number) => [[0, y + 1, 1, y], [1, y + 1, 2, y], [2, y + 1, 3, y], [3, y, 4, y + 1], [4, y, 5, y + 1], [5, y, 6, y + 1]] as Bar[];
/** 지지점 위 기둥 + 2층 + 당겨지는 방향 대각선 (재료 43칸) */
const DEEP: Bar[] = [...DECK_BARS, ...vt(0), ...vt(1), ...lv(1), ...lv(2), ...dg(0), ...dg(1)];
/** 네모 칸만 있는 다리 (흔들림) */
const SQUARE: Bar[] = [...DECK_BARS, ...[1, 2, 3, 4, 5].map((x) => [x, 0, x, 1] as Bar), ...[1, 2, 3, 4].map((x) => [x, 1, x + 1, 1] as Bar), [0, 0, 1, 1], [5, 1, 6, 0]];
/** 대각선을 긴 막대로 바꾼 다리 (누르는 긴 막대 → 약함) */
const LONG: Bar[] = [...DECK_BARS, ...[1, 2, 3, 4].map((x) => [x, 1, x + 1, 1] as Bar), ...[1, 2, 3, 4, 5].map((x) => [x, 0, x, 1] as Bar), [0, 0, 1, 1], [5, 1, 6, 0], [1, 1, 3, 0], [3, 0, 5, 1], [2, 1, 3, 0], [3, 0, 4, 1]];

describe("설계 규칙", () => {
  it("놓을 수 있는 막대: 1칸 가로·세로·대각선과 (2,1)·(1,2) 방향", () => {
    expect(isAllowedBar(0, 0, 1, 0)).toBe(true);
    expect(isAllowedBar(0, 0, 1, 1)).toBe(true);
    expect(isAllowedBar(0, 0, 2, 1)).toBe(true);
    expect(isAllowedBar(0, 0, 1, 2)).toBe(true);
  });
  it("다른 격자점을 지나치는 막대와 너무 긴 막대는 안 된다", () => {
    expect(isAllowedBar(0, 0, 2, 0)).toBe(false); // (1,0)을 지나침
    expect(isAllowedBar(0, 0, 2, 2)).toBe(false); // (1,1)을 지나침
    expect(isAllowedBar(0, 0, 3, 1)).toBe(false);
    expect(isAllowedBar(0, 0, 0, 0)).toBe(false);
    expect(isAllowedBar(6, 0, 7, 1)).toBe(false); // 격자 밖
  });
  it("상판은 재료에 세지 않고, 막대 길이의 합이 재료", () => {
    expect(materialUsed({ bars: DECK_BARS })).toBe(0);
    expect(materialUsed({ bars: [...DECK_BARS, [0, 0, 1, 1], [1, 1, 3, 0]] })).toBeCloseTo(Math.SQRT2 + Math.sqrt(5), 10);
    expect(isDeckBar([1, 0, 0, 0])).toBe(true);
  });
});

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
});

describe("중첩 원리: 영향선으로 더한 값 = 직접 다시 푼 값", () => {
  it("버스가 x=3.4에 있을 때 변위·막대 힘이 직접 해석과 1e-9 이내로 같다", () => {
    for (const bars of [P, DEEP]) {
      const setup = prepareCrossing({ bars });
      if (!setup.stable) throw new Error("unstable");
      const v = VEHICLES[3];
      const snap = snapshotAt(setup.inf, v, 3.4);
      const w = deckWeights(v, 3.4);
      const loads = w.map((wi, x) => ({ node: pointKey(x, 0), fx: 0, fy: -wi })).filter((l) => l.fy !== 0);
      const direct = solveTruss({ ...toModel({ bars }, DEFAULT_CONDITIONS), loads });
      if (!direct.stable) throw new Error("unstable");
      direct.displacements.forEach((d, k) => expect(Math.abs(snap.uy[k] - d.uy)).toBeLessThan(1e-9));
      direct.memberForces.forEach((f, k) => expect(Math.abs(snap.force[k] - f.force)).toBeLessThan(1e-9));
    }
  });
});

describe("막대 강도", () => {
  it("당기는 막대는 길이와 상관없이 같은 한계", () => {
    expect(memberCapacity(1, 1)).toBe(TENSION_LIMIT);
    expect(memberCapacity(Math.sqrt(5), 1)).toBe(TENSION_LIMIT);
  });
  it("누르는 막대는 길수록 약하다 (한계 ∝ 1/L², 짧으면 당김 한계와 같음)", () => {
    expect(memberCapacity(1, -1)).toBe(Math.min(TENSION_LIMIT, BUCKLING_K));
    expect(memberCapacity(Math.SQRT2, -1)).toBeCloseTo(BUCKLING_K / 2, 10);
    expect(memberCapacity(Math.sqrt(5), -1)).toBeCloseTo(BUCKLING_K / 5, 10);
  });
});

describe("차량 통과 결과 — 약한 다리는 무너지고 잘 만든 다리는 버틴다", () => {
  it("상판만 있거나 네모 칸만 있는 다리는 흔들려서 첫 차부터 무너진다", () => {
    for (const bars of [DECK_BARS, SQUARE]) {
      const r = runCrossing({ bars });
      expect(r.stable).toBe(false);
      expect(r.level).toBe(0);
    }
  });
  it("누르는 긴 막대를 쓴 다리 < 기본 트러스 < 깊게 잘 짠 다리", () => {
    const long = runCrossing({ bars: LONG }).level;
    const pratt = runCrossing({ bars: P }).level;
    const deep = runCrossing({ bars: DEEP }).level;
    expect(long).toBeLessThan(pratt);
    expect(pratt).toBeLessThan(deep);
    expect(deep).toBe(VEHICLES.length); // 덤프트럭 완주
  });
  it("깊게 잘 짠 다리는 기본 재료 예산(44칸) 안에 들어온다", () => {
    expect(materialUsed({ bars: DEEP })).toBeLessThanOrEqual(44);
  });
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
  it("무너질 때 이유는 끊어짐(member-strength) 또는 휘어 꺾임(buckling)", () => {
    const f = runCrossing({ bars: P }).vehicles.find((v) => !v.passed);
    expect(["member-strength", "buckling"]).toContain(f?.breakAt?.kind);
  });
});

describe("모둠 순위", () => {
  it("① 더 무거운 차 ② 재료를 적게 ③ 덜 처짐 순서", () => {
    const a = { level: 5, material: 40, refDeflection: 20 };
    const b = { level: 4, material: 10, refDeflection: 10 };
    const c = { level: 5, material: 30, refDeflection: 25 };
    const d = { level: 5, material: 30, refDeflection: 18 };
    expect([a, b, c, d].sort(compareRank)).toEqual([d, c, a, b]);
  });
});
