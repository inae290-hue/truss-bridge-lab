"use client";
// 여러 다리에 같은 차를 동시에 보내는 진행기.
// 경차 → … → 덤프트럭 순서로 모든 다리 위를 함께 달리고, 견디지 못한 다리는 그 자리에서 무너진다.
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { Bar } from "@/lib/bridge";
import {
  VEHICLES,
  crossingPositions,
  prepareCrossing,
  runCrossing,
  runVehicle,
  snapshotAt,
  type CrossingResult,
  type CrossingSetup,
  type Vehicle,
} from "@/lib/vehicles";
import type { DispMap } from "./TrussView";

const COLLAPSE_MS = 1400;
const MS_PER_STEP = 34;
const BANNER_MS = 1300;

export interface RunnerEntry {
  id: string;
  bars: Bar[];
}

export interface EntryView {
  disp: DispMap | null;
  vehicle: { v: Vehicle; frontX: number } | null;
  brokenMember: number | null;
  collapseT: number;
  status: "waiting" | "driving" | "collapsed" | "passed-all";
  /** 지금까지 건넌 차 수 */
  passed: number;
  failedOn: Vehicle | null;
}

interface Prepared {
  setup: CrossingSetup;
  result: CrossingResult;
}

export function prepareEntries(entries: RunnerEntry[]): Map<string, Prepared> {
  const m = new Map<string, Prepared>();
  for (const e of entries) m.set(e.id, { setup: prepareCrossing({ bars: e.bars }), result: runCrossing({ bars: e.bars }) });
  return m;
}

function toDisp(nodeIds: string[], ux: number[], uy: number[]): DispMap {
  const d: DispMap = new Map();
  nodeIds.forEach((id, k) => d.set(id, { ux: ux[k], uy: uy[k] }));
  return d;
}

const idleView = (): EntryView => ({
  disp: null,
  vehicle: null,
  brokenMember: null,
  collapseT: 0,
  status: "waiting",
  passed: 0,
  failedOn: null,
});

export function useShowRunner(entries: RunnerEntry[], vehicles: Vehicle[] = VEHICLES) {
  const key = entries.map((e) => e.id + ":" + e.bars.map((b) => b.join(",")).join("|")).join("/");
  const prepared = useMemo(() => prepareEntries(entries), [key]); // eslint-disable-line react-hooks/exhaustive-deps
  const [views, setViews] = useState<Record<string, EntryView>>({});
  const [phase, setPhase] = useState<"idle" | "banner" | "driving" | "done">("idle");
  const [vehicleIndex, setVehicleIndex] = useState(0);
  const [fast, setFast] = useState(false);
  const raf = useRef<number | null>(null);
  const fastRef = useRef(false);
  useEffect(() => {
    fastRef.current = fast;
  }, [fast]);

  const stop = useCallback(() => {
    if (raf.current) cancelAnimationFrame(raf.current);
    raf.current = null;
  }, []);

  useEffect(() => {
    stop();
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setPhase("idle");
    setViews({});
  }, [key, stop]);

  useEffect(() => stop, [stop]);

  const start = useCallback(() => {
    stop();
    // 진행 상태 (렌더와 별개로 ref에 보관)
    type St = {
      collapsedAt: number | null; // performance.now()
      frozen: { disp: DispMap | null; vehicle: EntryView["vehicle"]; broken: number | null } | null;
      passed: number;
      failedOn: Vehicle | null;
    };
    const st = new Map<string, St>();
    for (const e of entries) st.set(e.id, { collapsedAt: null, frozen: null, passed: 0, failedOn: null });

    let vi = 0;
    let pi = 0;
    let positions = crossingPositions(vehicles[0]);
    let mode: "banner" | "driving" = "banner";
    let bannerLeft = BANNER_MS;
    let last = performance.now();
    let acc = 0;
    setVehicleIndex(0);
    setPhase("banner");

    const render = (now: number, currentX: number | null) => {
      const out: Record<string, EntryView> = {};
      for (const e of entries) {
        const s = st.get(e.id)!;
        const p = prepared.get(e.id)!;
        if (s.collapsedAt !== null) {
          const t = Math.min(1, (now - s.collapsedAt) / COLLAPSE_MS);
          out[e.id] = {
            disp: s.frozen?.disp ?? null,
            vehicle: s.frozen?.vehicle ?? null,
            brokenMember: s.frozen?.broken ?? null,
            collapseT: t,
            status: "collapsed",
            passed: s.passed,
            failedOn: s.failedOn,
          };
          continue;
        }
        if (currentX === null || !p.setup.stable) {
          out[e.id] = { ...idleView(), status: vi >= vehicles.length ? "passed-all" : "waiting", passed: s.passed };
          continue;
        }
        const snap = snapshotAt(p.setup.inf, vehicles[vi], currentX);
        out[e.id] = {
          disp: toDisp(p.setup.inf.nodeIds, snap.ux, snap.uy),
          vehicle: { v: vehicles[vi], frontX: currentX },
          brokenMember: null,
          collapseT: 0,
          status: "driving",
          passed: s.passed,
          failedOn: null,
        };
      }
      setViews(out);
    };

    const tick = (now: number) => {
      const dt = now - last;
      last = now;
      const speed = fastRef.current ? 3 : 1;
      if (mode === "banner") {
        bannerLeft -= dt * speed;
        render(now, null);
        if (bannerLeft <= 0) {
          mode = "driving";
          setPhase("driving");
        }
        raf.current = requestAnimationFrame(tick);
        return;
      }
      acc += dt * speed;
      while (acc >= MS_PER_STEP && mode === "driving") {
        acc -= MS_PER_STEP;
        const x = positions[pi];
        const v = vehicles[vi];
        // 이 위치에서 무너지는 다리 확인
        for (const e of entries) {
          const s = st.get(e.id)!;
          if (s.collapsedAt !== null) continue;
          const p = prepared.get(e.id)!;
          if (!p.setup.stable) {
            if (x >= 0.5) {
              s.collapsedAt = now;
              s.failedOn = v;
              s.frozen = { disp: null, vehicle: { v, frontX: x }, broken: null };
            }
            continue;
          }
          const vr = p.result.vehicles.find((r) => r.vehicle.id === v.id) ?? runVehicle(p.setup.inf, v);
          if (vr.breakAt && x >= vr.breakAt.frontX - 1e-9) {
            const snap = snapshotAt(p.setup.inf, v, vr.breakAt.frontX);
            s.collapsedAt = now;
            s.failedOn = v;
            s.frozen = {
              disp: toDisp(p.setup.inf.nodeIds, snap.ux, snap.uy),
              vehicle: { v, frontX: vr.breakAt.frontX },
              broken: vr.breakAt.member,
            };
          }
        }
        pi++;
        if (pi >= positions.length) {
          for (const e of entries) {
            const s = st.get(e.id)!;
            if (s.collapsedAt === null) s.passed = vi + 1;
          }
          vi++;
          pi = 0;
          const alive = entries.some((e) => st.get(e.id)!.collapsedAt === null);
          if (vi >= vehicles.length || !alive) {
            render(now, null);
            // 무너지는 장면이 끝날 때까지 조금 더 그린다
            const endAt = now + COLLAPSE_MS;
            const finish = (t: number) => {
              render(t, null);
              if (t < endAt) raf.current = requestAnimationFrame(finish);
              else {
                setPhase("done");
                raf.current = null;
              }
            };
            raf.current = requestAnimationFrame(finish);
            return;
          }
          positions = crossingPositions(vehicles[vi]);
          mode = "banner";
          bannerLeft = BANNER_MS;
          setVehicleIndex(vi);
          setPhase("banner");
          break;
        }
      }
      render(now, mode === "driving" ? positions[Math.min(pi, positions.length - 1)] : null);
      raf.current = requestAnimationFrame(tick);
    };
    raf.current = requestAnimationFrame(tick);
  }, [entries, prepared, vehicles, stop]);

  const results = useMemo(() => {
    const r: Record<string, CrossingResult> = {};
    for (const [id, p] of prepared) r[id] = p.result;
    return r;
  }, [prepared]);

  return { views, phase, vehicleIndex, start, stop, fast, setFast, results, vehicles };
}
