// AI 구조대 연결 규격 (BRIDGE LAB 1~2차시 → AI 구조대)
// 이름은 drawone(app/analysis/types.ts)과 맞춤: nodes / elements / nodeI·nodeJ / utilization / member-strength·buckling / complete·collapsed·unstable
// 자세한 설명: docs/ai-rescue-spec.md

export const SNAPSHOT_SCHEMA = "bridge-lab/1" as const;

export type RescueStage = "design" | "present" | "test" | "result";

export interface SnapshotNode {
  id: string; // "x,y" (격자 좌표)
  position: [number, number]; // [x, y] 격자 단위, y=0이 상판
  kind: "deck" | "support" | "drawing";
}

export interface SnapshotElement {
  id: string; // "e0", "e1", … (bars 배열 순서)
  nodeI: string;
  nodeJ: string;
  kind: "deck" | "drawn"; // deck = 처음부터 있는 상판(뺄 수 없음)
  length: number; // 격자 칸
}

export interface ElementAnalysis {
  id: string;
  /** 차가 지나가는 동안 가장 큰 당김(+)·누름(-) 힘. 단위 없는 상대값 */
  maxTension: number;
  maxCompression: number; // 양수로 표기
  capacityTension: number;
  capacityCompression: number; // 길수록 작아짐 (좌굴)
  /** 기준 차(승용차)가 지날 때 한계 대비 비율 0~1+. 1을 넘으면 그 차에서 무너짐 */
  utilizationRef: number;
  /** 무너질 때 어떤 방식이 먼저인가 */
  governing: "member-strength" | "buckling";
}

export interface CrossingFailure {
  vehicleId: string; // "mini" | "car" | "suv" | "bus" | "truck" | "dump"
  frontX: number; // 차 앞바퀴 위치(칸)
  elementId: string;
  kind: "member-strength" | "buckling";
}

export interface BridgeSnapshot {
  schema: typeof SNAPSHOT_SCHEMA;
  stage: RescueStage;
  createdAt: string; // ISO
  group: { label: string };
  design: {
    grid: { width: number; height: number };
    nodes: SnapshotNode[];
    elements: SnapshotElement[];
    supports: { nodeId: string; type: "pin" | "roller" }[];
    materialUsed: number;
    materialBudget: number;
    reason: string; // 학생이 쓴 "우리 다리의 비밀"
  };
  analysis: {
    status: "stable" | "unstable";
    unstableReason?: "too-few-members" | "mechanism" | "invalid-geometry";
    /** 흔들리는 사각형 칸(대각선 없는 4변 칸)의 막대들 */
    openPanels: { elementIds: string[] }[];
    /** 한쪽 끝만 연결된(매달린) 막대 */
    danglingElementIds: string[];
    referenceVehicleId: "car";
    maxDeflection: { nodeId: string; value: number; index: number } | null; // index: 예시 다리 = 100
    elements: ElementAnalysis[];
    crossing: {
      status: "complete" | "collapsed" | "unstable";
      level: number; // 버틴 차 수 0~6
      passedVehicleIds: string[];
      failure: CrossingFailure | null;
    };
  };
  /** 설계 시간 동안의 미리 시험 기록 (최근 순) */
  history: { at: string; materialUsed: number; maxDeflectionIndex: number | null; stable: boolean }[];
}

export type RescueLevel = "warning" | "hint" | "question" | "praise";

export interface RescueMessage {
  id: string;
  level: RescueLevel;
  title: string; // 짧게 (예: "흔들리는 칸이 있어요")
  text: string; // 1~2문장, 정답·수치를 주지 않음
  /** 그림에서 강조할 막대·점 */
  targets?: { elementIds?: string[]; nodeIds?: string[] };
  /** 어떤 규칙/판단에서 나왔는지 (기록·디버깅용) */
  trigger: string;
}

/** AI 구조대 모듈이 구현할 함수. 동기·비동기 모두 가능 */
export type RescueProvider = (snapshot: BridgeSnapshot) => RescueMessage[] | Promise<RescueMessage[]>;
