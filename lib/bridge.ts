// 수업용 교량 모델: 격자 설계 ↔ 해석 모델 변환, 기본 도안, 두 설계 비교, 변경 요소 계산
import { solveTruss } from "./solver/solve";
import type { SolveResult, TrussModel, TrussNode } from "./solver/types";

export const GRID = { width: 6, height: 2 } as const; // x: 0~6, y: 0~2 (y=0이 다리 상판)

export type LoadCase = "vehicle" | "center" | "spread";

export interface Conditions {
  loadCase: LoadCase; // center: 가운데 한 점 / spread: 상판에 고르게
  maxMembers: number; // 사용할 수 있는 막대 수 (같은 재료 조건)
}

export const DEFAULT_CONDITIONS: Conditions = { loadCase: "center", maxMembers: 21 };

export const LOAD_CASE_LABEL: Record<LoadCase, string> = {
  vehicle: "차량 통과 시험 (경차 → 덤프트럭)",
  center: "가운데에 무게 한 개",
  spread: "상판 전체에 고르게",
};

/** 막대 하나 = 두 격자점 [x1,y1,x2,y2] (정규화: 작은 점이 앞) */
export type Bar = [number, number, number, number];

export interface Design {
  bars: Bar[];
}

export const pointKey = (x: number, y: number) => `${x},${y}`;

export function normalizeBar(b: Bar): Bar {
  const [x1, y1, x2, y2] = b;
  if (x1 < x2 || (x1 === x2 && y1 <= y2)) return [x1, y1, x2, y2];
  return [x2, y2, x1, y1];
}
export const barKey = (b: Bar) => normalizeBar(b).join(",");

/** 상판 점(y=0)은 항상 존재한다. */
export function deckPoints(): [number, number][] {
  return Array.from({ length: GRID.width + 1 }, (_, x) => [x, 0] as [number, number]);
}

export function designPoints(d: Design): [number, number][] {
  const set = new Map<string, [number, number]>();
  for (const p of deckPoints()) set.set(pointKey(p[0], p[1]), p);
  for (const [x1, y1, x2, y2] of d.bars) {
    set.set(pointKey(x1, y1), [x1, y1]);
    set.set(pointKey(x2, y2), [x2, y2]);
  }
  return [...set.values()];
}

export function toModel(d: Design, c: Conditions): TrussModel {
  const nodes: TrussNode[] = designPoints(d).map(([x, y]) => ({ id: pointKey(x, y), x, y }));
  const members = d.bars.map((b, i) => {
    const [x1, y1, x2, y2] = normalizeBar(b);
    return { id: `m${i}`, a: pointKey(x1, y1), b: pointKey(x2, y2) };
  });
  const supports = [
    { node: pointKey(0, 0), type: "pin" as const },
    { node: pointKey(GRID.width, 0), type: "roller" as const },
  ];
  const loads =
    c.loadCase !== "spread"
      ? [{ node: pointKey(GRID.width / 2, 0), fx: 0, fy: -1 }]
      : Array.from({ length: GRID.width - 1 }, (_, i) => ({
          node: pointKey(i + 1, 0),
          fx: 0,
          fy: -1 / (GRID.width - 1),
        }));
  return { nodes, members, supports, loads, EA: 1 };
}

export function runDesign(d: Design, c: Conditions): SolveResult {
  return solveTruss(toModel(d, c));
}

// ---------------- 기본 도안 (모두 막대 21개) ----------------
const chordsAndVerticals: Bar[] = [
  // 아래 현(상판) 6개
  ...Array.from({ length: 6 }, (_, i) => [i, 0, i + 1, 0] as Bar),
  // 위 현 4개 (x=1~5, y=1)
  ...Array.from({ length: 4 }, (_, i) => [i + 1, 1, i + 2, 1] as Bar),
  // 세로 막대 5개
  ...Array.from({ length: 5 }, (_, i) => [i + 1, 0, i + 1, 1] as Bar),
  // 양 끝 빗변 2개
  [0, 0, 1, 1],
  [5, 1, 6, 0],
];

export const TEMPLATES: Record<string, { name: string; hint: string; design: Design }> = {
  pratt: {
    name: "도안 가",
    hint: "가운데 쪽으로 내려가는 대각선",
    design: {
      bars: [...chordsAndVerticals, [1, 1, 2, 0], [2, 1, 3, 0], [3, 0, 4, 1], [4, 0, 5, 1]],
    },
  },
  howe: {
    name: "도안 나",
    hint: "가운데 쪽으로 올라가는 대각선",
    design: {
      bars: [...chordsAndVerticals, [1, 0, 2, 1], [2, 0, 3, 1], [3, 1, 4, 0], [4, 1, 5, 0]],
    },
  },
  oneway: {
    name: "도안 다",
    hint: "한쪽 방향으로만 기운 대각선",
    design: {
      bars: [...chordsAndVerticals, [1, 0, 2, 1], [2, 0, 3, 1], [3, 0, 4, 1], [4, 0, 5, 1]],
    },
  },
  open: {
    name: "빈 상판",
    hint: "상판만 있고 나머지는 직접 설계",
    design: { bars: Array.from({ length: 6 }, (_, i) => [i, 0, i + 1, 0] as Bar) },
  },
};

// ---------------- 그림 배율 (모든 화면이 같은 배율) ----------------
const refCache = new Map<LoadCase, number>();
/** 기준값: 도안 가(Pratt)의 최대 처짐. 모든 그림은 이 값을 기준으로 같은 배율로 그린다. */
export function referenceDeflection(loadCase: LoadCase): number {
  if (!refCache.has(loadCase)) {
    const r = runDesign(TEMPLATES.pratt.design, { ...DEFAULT_CONDITIONS, loadCase });
    refCache.set(loadCase, r.stable ? r.maxDeflection.value : 1);
  }
  return refCache.get(loadCase)!;
}
/** 기준 도안의 최대 처짐이 격자 0.45칸으로 보이도록 */
export function displayScale(loadCase: LoadCase): number {
  return 0.45 / referenceDeflection(loadCase);
}
/** 기준 도안 = 100으로 둔 처짐 지수 (교사가 수치 보기를 켰을 때만 표시) */
export function deflectionIndex(value: number, loadCase: LoadCase): number {
  return Math.round((value / referenceDeflection(loadCase)) * 100);
}

// ---------------- 두 설계 비교 ----------------
export interface Comparison {
  sameConditions: boolean;
  bothStable: boolean;
  moreDeflected: "A" | "B" | "same" | null;
  ratio: number | null; // 더 처진 쪽 / 덜 처진 쪽
  maxPointA: string | null;
  maxPointB: string | null;
}

export function compareResults(
  a: { result: SolveResult; conditions: Conditions },
  b: { result: SolveResult; conditions: Conditions },
): Comparison {
  const sameConditions = a.conditions.loadCase === b.conditions.loadCase;
  const ra = a.result;
  const rb = b.result;
  if (!ra.stable || !rb.stable) {
    return {
      sameConditions,
      bothStable: false,
      moreDeflected: null,
      ratio: null,
      maxPointA: ra.stable ? ra.maxDeflection.node : null,
      maxPointB: rb.stable ? rb.maxDeflection.node : null,
    };
  }
  const da = ra.maxDeflection.value;
  const db = rb.maxDeflection.value;
  const rel = Math.abs(da - db) / Math.max(da, db, 1e-12);
  const moreDeflected = rel < 0.02 ? "same" : da > db ? "A" : "B";
  return {
    sameConditions,
    bothStable: true,
    moreDeflected,
    ratio: Math.max(da, db) / Math.max(Math.min(da, db), 1e-12),
    maxPointA: ra.maxDeflection.node,
    maxPointB: rb.maxDeflection.node,
  };
}

// ---------------- 변경 요소 (변인 통제) ----------------
export interface DesignDiff {
  added: Bar[];
  removed: Bar[];
  changeCount: number; // 막대 하나를 옮긴 것(빼고 넣기)은 1로 센다
}

export function diffDesigns(prev: Design, next: Design): DesignDiff {
  const pk = new Set(prev.bars.map(barKey));
  const nk = new Set(next.bars.map(barKey));
  const added = next.bars.filter((b) => !pk.has(barKey(b)));
  const removed = prev.bars.filter((b) => !nk.has(barKey(b)));
  return { added, removed, changeCount: Math.max(added.length, removed.length) };
}

export function pointLabel(key: string | null): string {
  if (!key) return "-";
  const [x, y] = key.split(",").map(Number);
  const col = "ㄱㄴㄷㄹㅁㅂㅅ"[x] ?? String(x);
  const row = y === 0 ? "상판" : y === 1 ? "1층" : "2층";
  return `${row} ${col}`;
}
