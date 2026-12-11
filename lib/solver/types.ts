// 2차원 핀 절점 트러스 해석에 쓰는 자료형
// 좌표·하중·EA는 모두 "상대 단위"이다. 앱은 두 설계의 처짐을 비교하는 데만 쓴다.

export type NodeId = string;

export interface TrussNode {
  id: NodeId;
  x: number; // 격자 단위 (오른쪽 +)
  y: number; // 격자 단위 (위쪽 +)
}

export interface TrussMember {
  id: string;
  a: NodeId;
  b: NodeId;
}

export type SupportType = "pin" | "roller"; // pin: x,y 고정 / roller: y만 고정

export interface Support {
  node: NodeId;
  type: SupportType;
}

export interface PointLoad {
  node: NodeId;
  fx: number;
  fy: number; // 아래 방향 하중은 음수
}

export interface TrussModel {
  nodes: TrussNode[];
  members: TrussMember[];
  supports: Support[];
  loads: PointLoad[];
  EA?: number; // 모든 부재 동일 (같은 스파게티 면). 기본 1
}

export interface NodeDisplacement {
  node: NodeId;
  ux: number;
  uy: number;
}

export interface MemberForce {
  member: string;
  force: number; // + 인장, - 압축
}

export interface Reaction {
  node: NodeId;
  rx: number;
  ry: number;
}

export type UnstableReason =
  | "too_few_members" // m + r < 2j
  | "mechanism" // 강성행렬이 특이 (기하학적으로 흔들림)
  | "invalid_geometry"; // 길이 0 부재, 없는 절점 참조 등

export type SolveResult =
  | {
      stable: true;
      displacements: NodeDisplacement[];
      memberForces: MemberForce[];
      reactions: Reaction[];
      maxDeflection: { node: NodeId; value: number }; // 아래 방향 처짐(양수)
    }
  | {
      stable: false;
      reason: UnstableReason;
      detail?: string;
    };
