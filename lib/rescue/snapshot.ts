// 학생 다리 → AI 구조대에 넘길 BridgeSnapshot 만들기 (계산은 모두 여기서, AI는 계산하지 않음)
import { GRID, barLength, isDeckBar, materialUsed, normalizeBar, pointKey, type Bar } from "@/lib/bridge";
import {
  BUCKLING_K,
  REFERENCE_VEHICLE,
  TENSION_LIMIT,
  VEHICLES,
  crossingDeflectionIndex,
  crossingPositions,
  danglingMembers,
  memberCapacity,
  prepareCrossing,
  runCrossing,
  snapshotAt,
} from "@/lib/vehicles";
import { SNAPSHOT_SCHEMA, type BridgeSnapshot, type RescueStage } from "./types";

export function findOpenPanels(bars: Bar[]): number[][] {
  const idx = new Map(bars.map((b, i) => [normalizeBar(b).join(","), i]));
  const has = (b: Bar) => idx.get(normalizeBar(b).join(","));
  const out: number[][] = [];
  for (let x = 0; x < GRID.width; x++) {
    for (let y = 0; y < GRID.height; y++) {
      const sides = [has([x, y, x + 1, y]), has([x + 1, y, x + 1, y + 1]), has([x, y + 1, x + 1, y + 1]), has([x, y, x, y + 1])];
      if (sides.some((s) => s === undefined)) continue;
      const diag = has([x, y, x + 1, y + 1]) !== undefined || has([x + 1, y, x, y + 1]) !== undefined;
      if (!diag) out.push(sides as number[]);
    }
  }
  return out;
}

export function findDangling(bars: Bar[]): number[] {
  return [...danglingMembers(bars)].sort((a, b) => a - b);
}

export function buildSnapshot(params: {
  bars: Bar[];
  stage: RescueStage;
  groupLabel: string;
  materialBudget: number;
  reason?: string;
  history?: BridgeSnapshot["history"];
}): BridgeSnapshot {
  const { bars } = params;
  const pts = new Map<string, [number, number]>();
  for (let x = 0; x <= GRID.width; x++) pts.set(pointKey(x, 0), [x, 0]);
  for (const b of bars) {
    pts.set(pointKey(b[0], b[1]), [b[0], b[1]]);
    pts.set(pointKey(b[2], b[3]), [b[2], b[3]]);
  }
  const nodes = [...pts.entries()].map(([id, p]) => ({
    id,
    position: p,
    kind: (id === "0,0" || id === `${GRID.width},0` ? "support" : p[1] === 0 ? "deck" : "drawing") as "support" | "deck" | "drawing",
  }));
  const elements = bars.map((b, i) => {
    const [x1, y1, x2, y2] = normalizeBar(b);
    return { id: `e${i}`, nodeI: pointKey(x1, y1), nodeJ: pointKey(x2, y2), kind: (isDeckBar(b) ? "deck" : "drawn") as "deck" | "drawn", length: round(barLength(b)) };
  });

  const setup = prepareCrossing({ bars });
  const crossing = runCrossing({ bars });

  let elementAnalysis: BridgeSnapshot["analysis"]["elements"] = [];
  if (setup.stable) {
    const maxT = new Array<number>(bars.length).fill(0);
    const maxC = new Array<number>(bars.length).fill(0);
    const refUtil = new Array<number>(bars.length).fill(0);
    for (const v of VEHICLES) {
      for (const x of crossingPositions(v)) {
        const s = snapshotAt(setup.inf, v, x);
        s.force.forEach((f, k) => {
          if (f > maxT[k]) maxT[k] = f;
          if (-f > maxC[k]) maxC[k] = -f;
          if (v.id === REFERENCE_VEHICLE.id) {
            const u = Math.abs(f) / memberCapacity(setup.inf.memberLengths[k], f);
            if (u > refUtil[k]) refUtil[k] = u;
          }
        });
      }
    }
    elementAnalysis = bars.map((b, k) => {
      const L = setup.inf.memberLengths[k];
      const capC = Math.min(TENSION_LIMIT, BUCKLING_K / (L * L));
      return {
        id: `e${k}`,
        maxTension: round(maxT[k]),
        maxCompression: round(maxC[k]),
        capacityTension: TENSION_LIMIT,
        capacityCompression: round(capC),
        utilizationRef: round(refUtil[k]),
        governing: maxC[k] / capC > maxT[k] / TENSION_LIMIT && capC < TENSION_LIMIT ? "buckling" : "member-strength",
      };
    });
  }

  const fail = crossing.vehicles.find((v) => !v.passed);
  return {
    schema: SNAPSHOT_SCHEMA,
    stage: params.stage,
    createdAt: new Date().toISOString(),
    group: { label: params.groupLabel },
    design: {
      grid: { width: GRID.width, height: GRID.height },
      nodes,
      elements,
      supports: [
        { nodeId: "0,0", type: "pin" },
        { nodeId: `${GRID.width},0`, type: "roller" },
      ],
      materialUsed: round(materialUsed({ bars })),
      materialBudget: params.materialBudget,
      reason: params.reason ?? "",
    },
    analysis: {
      status: setup.stable ? "stable" : "unstable",
      unstableReason: setup.stable
        ? undefined
        : crossing.reason?.includes("막대") && crossing.reason.includes("<")
          ? "too-few-members"
          : "mechanism",
      openPanels: findOpenPanels(bars).map((ids) => ({ elementIds: ids.map((i) => `e${i}`) })),
      danglingElementIds: findDangling(bars).map((i) => `e${i}`),
      referenceVehicleId: "car",
      maxDeflection:
        crossing.refDeflection != null && crossing.refDeflectionNode
          ? { nodeId: crossing.refDeflectionNode, value: round(crossing.refDeflection), index: crossingDeflectionIndex(crossing.refDeflection) }
          : null,
      elements: elementAnalysis,
      crossing: {
        status: !crossing.stable ? "unstable" : fail ? "collapsed" : "complete",
        level: crossing.level,
        passedVehicleIds: crossing.vehicles.filter((v) => v.passed).map((v) => v.vehicle.id),
        failure:
          fail && fail.breakAt
            ? { vehicleId: fail.vehicle.id, frontX: round(fail.breakAt.frontX), elementId: `e${fail.breakAt.member}`, kind: fail.breakAt.kind }
            : null,
      },
    },
    history: params.history ?? [],
  };
}

function round(v: number) {
  return Math.round(v * 1000) / 1000;
}
