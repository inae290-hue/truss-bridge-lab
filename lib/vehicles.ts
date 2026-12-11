// 차량 통과 시험: 차가 상판 위를 왼쪽 → 오른쪽으로 지나갈 때의 처짐과 막대 강도를 계산한다.
//
// 계산 원리
// 1) 영향선(influence): 상판 점 하나에 무게 1을 올렸을 때의 변위·막대 힘을 점마다 한 번씩 구해 둔다.
// 2) 차 바퀴(축)가 상판 점 사이에 있으면, 가까운 두 점에 거리 비율로 나누어 싣는다(지렛대 원리).
// 3) 선형 탄성이므로 여러 바퀴의 효과는 더하면 된다(중첩). → 직접 다시 푼 값과 같음을 테스트로 확인.
// 4) 막대 강도: 당김(인장)은 TENSION_LIMIT까지, 누름(압축)은 막대가 길수록 쉽게 휘어 꺾인다(좌굴).
//    압축 한계 = min(TENSION_LIMIT, BUCKLING_K / L²)  ← 오일러 좌굴처럼 길이 제곱에 반비례
// 5) 차가 지나가는 동안 어느 막대라도 한계를 넘으면 다리가 무너진다.
//    당기는 막대가 끊어지면 member-strength, 누르는 긴 막대가 휘어 꺾이면 buckling (drawone과 같은 이름).
//
// 모든 값은 상대 단위다. 실제 스파게티의 강도를 재현하는 것이 아니라, 설계끼리 비교하기 위한 이상화된 모델이다.

import { GRID, pointKey, toModel, TEMPLATES, DEFAULT_CONDITIONS, type Comparison, type Design } from "./bridge";
import { solveTruss } from "./solver/solve";

export const TENSION_LIMIT = 5;
export const BUCKLING_K = 7;

export interface Vehicle {
  id: string;
  name: string;
  weight: number; // 상대 무게
  axles: { offset: number; share: number }[]; // offset: 앞바퀴에서 뒤로 떨어진 거리(격자 칸), share: 무게 비율
  length: number; // 그림용 차 길이(칸)
}

export const VEHICLES: Vehicle[] = [
  { id: "mini", name: "경차", weight: 1.0, length: 0.7, axles: [{ offset: 0, share: 0.5 }, { offset: 0.45, share: 0.5 }] },
  { id: "car", name: "승용차", weight: 1.6, length: 0.85, axles: [{ offset: 0, share: 0.48 }, { offset: 0.55, share: 0.52 }] },
  { id: "suv", name: "SUV", weight: 2.4, length: 0.95, axles: [{ offset: 0, share: 0.47 }, { offset: 0.6, share: 0.53 }] },
  { id: "bus", name: "버스", weight: 3.3, length: 1.5, axles: [{ offset: 0, share: 0.4 }, { offset: 1.15, share: 0.6 }] },
  { id: "truck", name: "트럭", weight: 4.5, length: 1.3, axles: [{ offset: 0, share: 0.3 }, { offset: 0.95, share: 0.7 }] },
  { id: "dump", name: "덤프트럭", weight: 6.0, length: 1.45, axles: [{ offset: 0, share: 0.25 }, { offset: 0.8, share: 0.375 }, { offset: 1.1, share: 0.375 }] },
];

/** 처짐 비교에 쓰는 기준 차 (모든 그림·비교 막대가 이 차 기준) */
export const REFERENCE_VEHICLE = VEHICLES[1];

const STEP = 0.1; // 차 이동 간격(칸)

export function memberCapacity(length: number, force: number): number {
  return force >= 0 ? TENSION_LIMIT : Math.min(TENSION_LIMIT, BUCKLING_K / (length * length));
}

interface Influence {
  nodeIds: string[];
  memberLengths: number[];
  /** deck x(0..width) → 그 점에 아래로 1을 실었을 때 [절점별 uy, ux], [막대별 힘] */
  uy: number[][];
  ux: number[][];
  force: number[][];
}

export type CrossingSetup =
  | { stable: false; reason: string }
  | { stable: true; inf: Influence };

/** 설계 하나의 영향선을 구한다. 불안정하면 stable:false */
/** 한쪽 끝만 연결된(매달린) 막대 순번. 매달린 막대를 빼면 또 매달리는 막대가 생길 수 있어 반복한다.
 *  매달린 막대는 힘을 전하지 않으므로 계산에서 빼지만, 그림과 AI 구조대 경고에는 남긴다. */
export function danglingMembers(bars: Design["bars"]): Set<number> {
  const out = new Set<number>();
  const fixed = new Set<string>([pointKey(0, 0), pointKey(GRID.width, 0)]);
  for (let x = 0; x <= GRID.width; x++) fixed.add(pointKey(x, 0)); // 상판 점은 상판 막대로 항상 연결
  let changed = true;
  while (changed) {
    changed = false;
    const deg = new Map<string, number>();
    bars.forEach((b, i) => {
      if (out.has(i)) return;
      for (const k of [pointKey(b[0], b[1]), pointKey(b[2], b[3])]) deg.set(k, (deg.get(k) ?? 0) + 1);
    });
    bars.forEach((b, i) => {
      if (out.has(i)) return;
      const a = pointKey(b[0], b[1]);
      const c = pointKey(b[2], b[3]);
      if ((deg.get(a) === 1 && !fixed.has(a)) || (deg.get(c) === 1 && !fixed.has(c))) {
        out.add(i);
        changed = true;
      }
    });
  }
  return out;
}

export function prepareCrossing(design: Design): CrossingSetup {
  const dangling = danglingMembers(design.bars);
  const activeIdx = design.bars.map((_, i) => i).filter((i) => !dangling.has(i));
  const base = toModel({ bars: activeIdx.map((i) => design.bars[i]) }, DEFAULT_CONDITIONS);
  const n = GRID.width;
  const uy: number[][] = [];
  const ux: number[][] = [];
  const force: number[][] = [];
  let nodeIds: string[] = [];
  for (let x = 0; x <= n; x++) {
    const r = solveTruss({ ...base, loads: [{ node: pointKey(x, 0), fx: 0, fy: -1 }] });
    if (!r.stable) return { stable: false, reason: r.detail ?? "구조가 흔들려요" };
    nodeIds = r.displacements.map((d) => d.node);
    uy.push(r.displacements.map((d) => d.uy));
    ux.push(r.displacements.map((d) => d.ux));
    // 막대 힘은 원래 bars 순번에 맞춰 펼친다 (매달린 막대 = 0)
    const full = new Array<number>(design.bars.length).fill(0);
    r.memberForces.forEach((f, k) => (full[activeIdx[k]] = f.force));
    force.push(full);
  }
  const memberLengths = design.bars.map((b) => Math.hypot(b[2] - b[0], b[3] - b[1]));
  return { stable: true, inf: { nodeIds, memberLengths, uy, ux, force } };
}

/** 바퀴 위치들 → 상판 점별 실린 무게 */
export function deckWeights(vehicle: Vehicle, frontX: number, weight = vehicle.weight): number[] {
  const w = new Array<number>(GRID.width + 1).fill(0);
  for (const a of vehicle.axles) {
    const x = frontX - a.offset;
    if (x < 0 || x > GRID.width) continue; // 다리 밖
    const i = Math.min(Math.floor(x), GRID.width - 1);
    const t = x - i;
    w[i] += weight * a.share * (1 - t);
    w[i + 1] += weight * a.share * t;
  }
  return w;
}

export interface Snapshot {
  frontX: number;
  ux: number[]; // 절점 순서는 inf.nodeIds
  uy: number[];
  force: number[];
  worstRatio: number; // 가장 위험한 막대의 (힘/한계)
  worstMember: number;
}

export function snapshotAt(inf: Influence, vehicle: Vehicle, frontX: number, weight = vehicle.weight): Snapshot {
  const w = deckWeights(vehicle, frontX, weight);
  const nN = inf.nodeIds.length;
  const nM = inf.memberLengths.length;
  const ux = new Array<number>(nN).fill(0);
  const uy = new Array<number>(nN).fill(0);
  const force = new Array<number>(nM).fill(0);
  w.forEach((wi, i) => {
    if (!wi) return;
    for (let k = 0; k < nN; k++) {
      ux[k] += wi * inf.ux[i][k];
      uy[k] += wi * inf.uy[i][k];
    }
    for (let k = 0; k < nM; k++) force[k] += wi * inf.force[i][k];
  });
  let worstRatio = 0;
  let worstMember = -1;
  force.forEach((f, k) => {
    const ratio = Math.abs(f) / memberCapacity(inf.memberLengths[k], f);
    if (ratio > worstRatio) {
      worstRatio = ratio;
      worstMember = k;
    }
  });
  return { frontX, ux, uy, force, worstRatio, worstMember };
}

/** 차가 처음 바퀴가 다리에 닿을 때부터 마지막 바퀴가 빠질 때까지의 앞바퀴 위치들 */
export function crossingPositions(vehicle: Vehicle): number[] {
  const back = Math.max(...vehicle.axles.map((a) => a.offset));
  const out: number[] = [];
  for (let x = 0; x <= GRID.width + back + 1e-9; x += STEP) out.push(Math.round(x * 1000) / 1000);
  return out;
}

export type FailureKind = "member-strength" | "buckling";
export const FAILURE_LABEL: Record<FailureKind, string> = {
  "member-strength": "막대가 끊어졌어요",
  buckling: "누르는 힘을 받던 막대가 휘어 꺾였어요",
};

export interface VehicleResult {
  vehicle: Vehicle;
  passed: boolean;
  maxDeflection: number; // 지나가는 동안 가장 많이 내려간 정도
  maxDeflectionNode: string;
  worstRatio: number; // 지나가는 동안 가장 위험했던 순간
  breakAt?: { frontX: number; member: number; kind: FailureKind }; // 무너진 순간
}

export interface CrossingResult {
  stable: boolean;
  reason?: string;
  vehicles: VehicleResult[];
  /** 통과한 가장 무거운 차의 순번 (0 = 아무것도 못 지나감, 6 = 덤프트럭까지) */
  level: number;
  /** 기준 차(승용차)가 지나갈 때의 최대 처짐 — 처짐 비교에 사용 */
  refDeflection: number | null;
  refDeflectionNode: string | null;
}

export function runVehicle(inf: Influence, v: Vehicle): VehicleResult {
  let maxDef = 0;
  let maxNode = "";
  let worst = 0;
  let breakAt: VehicleResult["breakAt"];
  for (const x of crossingPositions(v)) {
    const s = snapshotAt(inf, v, x);
    s.uy.forEach((u, k) => {
      if (-u > maxDef) {
        maxDef = -u;
        maxNode = inf.nodeIds[k];
      }
    });
    if (s.worstRatio > worst) worst = s.worstRatio;
    if (!breakAt && s.worstRatio > 1) {
      const f = s.force[s.worstMember];
      const L = inf.memberLengths[s.worstMember];
      const kind: FailureKind = f < 0 && BUCKLING_K / (L * L) < TENSION_LIMIT ? "buckling" : "member-strength";
      breakAt = { frontX: x, member: s.worstMember, kind };
    }
  }
  return { vehicle: v, passed: !breakAt, maxDeflection: maxDef, maxDeflectionNode: maxNode, worstRatio: worst, breakAt };
}

export function runCrossing(design: Design): CrossingResult {
  const setup = prepareCrossing(design);
  if (!setup.stable) {
    return { stable: false, reason: setup.reason, vehicles: [], level: 0, refDeflection: null, refDeflectionNode: null };
  }
  const vehicles = VEHICLES.map((v) => runVehicle(setup.inf, v));
  let level = 0;
  for (const r of vehicles) {
    if (r.passed) level++;
    else break;
  }
  const ref = runVehicle(setup.inf, { ...REFERENCE_VEHICLE });
  return {
    stable: true,
    vehicles,
    level,
    refDeflection: ref.maxDeflection,
    refDeflectionNode: ref.maxDeflectionNode,
  };
}

export function levelName(level: number): string {
  return level === 0 ? "통과한 차 없음" : `${VEHICLES[level - 1].name}까지 통과`;
}

// ---------- 그림 배율 (모든 화면이 같은 배율) ----------
let refDef: number | null = null;
/** 도안 가가 승용차를 견딜 때의 최대 처짐 */
export function referenceCrossingDeflection(): number {
  if (refDef === null) {
    const r = runCrossing(TEMPLATES.pratt.design);
    refDef = r.refDeflection ?? 1;
  }
  return refDef;
}
/** 기준 도안 + 승용차의 최대 처짐이 격자 0.3칸으로 보이도록 */
export function crossingScale(): number {
  return 0.3 / referenceCrossingDeflection();
}
export function crossingDeflectionIndex(v: number): number {
  return Math.round((v / referenceCrossingDeflection()) * 100);
}

// ---------- 모둠 비교 순위 ----------
export interface RankKey {
  level: number;
  material: number;
  refDeflection: number | null;
}
/** 순위: ① 더 무거운 차까지 버팀 ② 같으면 재료를 적게 씀 ③ 같으면 덜 처짐 */
export function compareRank(a: RankKey, b: RankKey): number {
  if (a.level !== b.level) return b.level - a.level;
  if (Math.abs(a.material - b.material) > 0.05) return a.material - b.material;
  const da = a.refDeflection ?? Infinity;
  const db = b.refDeflection ?? Infinity;
  if (Math.abs(da - db) / Math.max(da, db, 1e-12) > 0.01) return da - db;
  return 0;
}

// ---------- 두 설계의 차량 시험 비교 (AI 질문 분류에 사용) ----------
export interface CrossingComparison extends Comparison {
  levelA: number;
  levelB: number;
}
export function compareCrossings(a: CrossingResult, b: CrossingResult, sameConditions = true): CrossingComparison {
  const base = { sameConditions, levelA: a.level, levelB: b.level };
  if (!a.stable || !b.stable || a.refDeflection == null || b.refDeflection == null) {
    return { ...base, bothStable: false, moreDeflected: null, ratio: null, maxPointA: a.refDeflectionNode, maxPointB: b.refDeflectionNode };
  }
  const da = a.refDeflection;
  const db = b.refDeflection;
  const rel = Math.abs(da - db) / Math.max(da, db, 1e-12);
  return {
    ...base,
    bothStable: true,
    moreDeflected: rel < 0.02 ? "same" : da > db ? "A" : "B",
    ratio: Math.max(da, db) / Math.max(Math.min(da, db), 1e-12),
    maxPointA: a.refDeflectionNode,
    maxPointB: b.refDeflectionNode,
  };
}

/** DB에 저장할 요약 (교사 화면·모둠 비교용) */
export function summarizeCrossing(r: CrossingResult) {
  const f = r.vehicles.find((v) => !v.passed);
  return {
    test: "vehicle",
    stable: r.stable,
    level: r.level,
    refDeflection: r.refDeflection,
    refDeflectionNode: r.refDeflectionNode,
    fail: f ? { vehicle: f.vehicle.id, kind: f.breakAt?.kind ?? null } : null,
  };
}
