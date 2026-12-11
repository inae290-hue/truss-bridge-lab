// 직접 강성법(Direct Stiffness Method)으로 2차원 핀 절점 트러스를 푼다.
// 가정: 선형 탄성, 미소 변형, 모든 부재의 EA 동일, 하중은 절점에만 작용.
// 이 모듈은 UI·DB·AI와 무관한 순수 함수이며, tests/solver.test.ts로 손계산 해와 비교해 검증한다.

import type {
  MemberForce,
  NodeDisplacement,
  Reaction,
  SolveResult,
  TrussModel,
} from "./types";

const GEOM_EPS = 1e-9;
// 피벗이 (가장 큰 대각 성분 × PIVOT_TOL)보다 작으면 특이 행렬(메커니즘)로 본다.
const PIVOT_TOL = 1e-9;

export function solveTruss(model: TrussModel): SolveResult {
  const EA = model.EA ?? 1;
  const nodes = model.nodes;
  const index = new Map<string, number>();
  nodes.forEach((n, i) => index.set(n.id, i));

  // ---- 입력 검사 ----
  for (const m of model.members) {
    if (!index.has(m.a) || !index.has(m.b)) {
      return { stable: false, reason: "invalid_geometry", detail: `부재 ${m.id}가 없는 점을 잇고 있어요.` };
    }
    if (m.a === m.b) {
      return { stable: false, reason: "invalid_geometry", detail: `부재 ${m.id}의 양 끝이 같은 점이에요.` };
    }
    const A = nodes[index.get(m.a)!];
    const B = nodes[index.get(m.b)!];
    if (Math.hypot(B.x - A.x, B.y - A.y) < GEOM_EPS) {
      return { stable: false, reason: "invalid_geometry", detail: `부재 ${m.id}의 길이가 0이에요.` };
    }
  }
  for (const s of model.supports) {
    if (!index.has(s.node)) return { stable: false, reason: "invalid_geometry", detail: "지지점이 없는 점에 있어요." };
  }
  for (const l of model.loads) {
    if (!index.has(l.node)) return { stable: false, reason: "invalid_geometry", detail: "하중이 없는 점에 있어요." };
  }

  const j = nodes.length;
  const nDof = 2 * j;

  // ---- 구속 자유도 ----
  const restrained = new Array<boolean>(nDof).fill(false);
  for (const s of model.supports) {
    const i = index.get(s.node)!;
    if (s.type === "pin") restrained[2 * i] = true;
    restrained[2 * i + 1] = true;
  }
  const r = restrained.filter(Boolean).length;
  const m = model.members.length;

  // ---- 필요조건: m + r >= 2j ----
  if (m + r < 2 * j) {
    return {
      stable: false,
      reason: "too_few_members",
      detail: `막대 ${m}개 + 지지 ${r}개 < 점 ${j}개 × 2`,
    };
  }

  // ---- 전체 강성행렬 조립 ----
  const K: number[][] = Array.from({ length: nDof }, () => new Array<number>(nDof).fill(0));
  const geom = model.members.map((mem) => {
    const ia = index.get(mem.a)!;
    const ib = index.get(mem.b)!;
    const dx = nodes[ib].x - nodes[ia].x;
    const dy = nodes[ib].y - nodes[ia].y;
    const L = Math.hypot(dx, dy);
    return { ia, ib, c: dx / L, s: dy / L, L };
  });

  for (const g of geom) {
    const k = EA / g.L;
    const { c, s } = g;
    const local = [
      [c * c, c * s, -c * c, -c * s],
      [c * s, s * s, -c * s, -s * s],
      [-c * c, -c * s, c * c, c * s],
      [-c * s, -s * s, c * s, s * s],
    ];
    const dofs = [2 * g.ia, 2 * g.ia + 1, 2 * g.ib, 2 * g.ib + 1];
    for (let p = 0; p < 4; p++) {
      for (let q = 0; q < 4; q++) {
        K[dofs[p]][dofs[q]] += k * local[p][q];
      }
    }
  }

  // ---- 하중 벡터 ----
  const F = new Array<number>(nDof).fill(0);
  for (const l of model.loads) {
    const i = index.get(l.node)!;
    F[2 * i] += l.fx;
    F[2 * i + 1] += l.fy;
  }

  // ---- 자유 자유도에 대한 축소 연립방정식 ----
  const free: number[] = [];
  for (let d = 0; d < nDof; d++) if (!restrained[d]) free.push(d);

  const Kff = free.map((a) => free.map((b) => K[a][b]));
  const Ff = free.map((a) => F[a]);
  const uf = gaussSolve(Kff, Ff);
  if (uf === null) {
    return { stable: false, reason: "mechanism", detail: "구조가 흔들릴 수 있는 부분이 있어요." };
  }

  const u = new Array<number>(nDof).fill(0);
  free.forEach((d, k) => (u[d] = uf[k]));

  // ---- 결과 정리 ----
  const displacements: NodeDisplacement[] = nodes.map((n, i) => ({
    node: n.id,
    ux: u[2 * i],
    uy: u[2 * i + 1],
  }));

  const memberForces: MemberForce[] = model.members.map((mem, k) => {
    const g = geom[k];
    const du = u[2 * g.ib] - u[2 * g.ia];
    const dv = u[2 * g.ib + 1] - u[2 * g.ia + 1];
    return { member: mem.id, force: (EA / g.L) * (du * g.c + dv * g.s) };
  });

  // 반력 = K·u − F (구속 자유도에서)
  const reactions: Reaction[] = [];
  for (const s of model.supports) {
    const i = index.get(s.node)!;
    const rx = restrained[2 * i] ? dot(K[2 * i], u) - F[2 * i] : 0;
    const ry = dot(K[2 * i + 1], u) - F[2 * i + 1];
    reactions.push({ node: s.node, rx, ry });
  }

  let maxNode = nodes[0]?.id ?? "";
  let maxVal = 0;
  displacements.forEach((d) => {
    const down = -d.uy;
    if (down > maxVal) {
      maxVal = down;
      maxNode = d.node;
    }
  });

  return {
    stable: true,
    displacements,
    memberForces,
    reactions,
    maxDeflection: { node: maxNode, value: maxVal },
  };
}

function dot(a: number[], b: number[]): number {
  let s = 0;
  for (let i = 0; i < a.length; i++) s += a[i] * b[i];
  return s;
}

/** 부분 피벗 가우스 소거. 특이 행렬이면 null. */
export function gaussSolve(Ain: number[][], bin: number[]): number[] | null {
  const n = bin.length;
  if (n === 0) return [];
  const A = Ain.map((row) => row.slice());
  const b = bin.slice();
  let scale = 0;
  for (let i = 0; i < n; i++) scale = Math.max(scale, Math.abs(A[i][i]));
  if (scale === 0) return null;
  const tol = scale * PIVOT_TOL;

  for (let col = 0; col < n; col++) {
    let piv = col;
    for (let r = col + 1; r < n; r++) if (Math.abs(A[r][col]) > Math.abs(A[piv][col])) piv = r;
    if (Math.abs(A[piv][col]) < tol) return null;
    if (piv !== col) {
      [A[piv], A[col]] = [A[col], A[piv]];
      [b[piv], b[col]] = [b[col], b[piv]];
    }
    for (let r = col + 1; r < n; r++) {
      const f = A[r][col] / A[col][col];
      if (f === 0) continue;
      for (let c = col; c < n; c++) A[r][c] -= f * A[col][c];
      b[r] -= f * b[col];
    }
  }
  const x = new Array<number>(n).fill(0);
  for (let r = n - 1; r >= 0; r--) {
    let s = b[r];
    for (let c = r + 1; c < n; c++) s -= A[r][c] * x[c];
    x[r] = s / A[r][r];
  }
  return x;
}
