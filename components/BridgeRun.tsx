"use client";
// 다리 하나 또는 몇 개에 차를 보내 보는 작은 실험 (미리 시험, 워밍업 시범)
import { useEffect, useRef } from "react";
import TrussView from "./TrussView";
import { useShowRunner, type RunnerEntry } from "./useShowRunner";
import { VehicleLadder } from "./ui";
import type { Vehicle } from "@/lib/vehicles";

export default function BridgeRun({
  entries,
  vehicles,
  labels,
  startLabel = "▶ 차 보내기",
  columns = 1,
  hint,
  autoStart,
}: {
  entries: RunnerEntry[];
  vehicles: Vehicle[];
  labels?: Record<string, React.ReactNode>;
  startLabel?: string;
  columns?: 1 | 2;
  hint?: React.ReactNode;
  autoStart?: boolean;
}) {
  const r = useShowRunner(entries, vehicles);
  const startRef = useRef(r.start);
  useEffect(() => {
    startRef.current = r.start;
  }, [r.start]);
  useEffect(() => {
    if (autoStart) {
      const t = setTimeout(() => startRef.current(), 50);
      return () => clearTimeout(t);
    }
  }, [autoStart]);
  const running = r.phase === "banner" || r.phase === "driving";
  return (
    <div className="space-y-3">
      <div className={`grid gap-4 ${columns === 2 ? "md:grid-cols-2" : ""}`}>
        {entries.map((e) => {
          const v = r.views[e.id];
          return (
            <div key={e.id} className="space-y-2">
              <TrussView
                bars={e.bars}
                label={labels?.[e.id]}
                disp={v?.disp}
                vehicle={v?.vehicle}
                brokenMember={v?.brokenMember}
                collapseT={v?.collapseT ?? 0}
              />
              {r.phase !== "idle" && (
                <VehicleLadder
                  vehicles={vehicles}
                  passed={v?.passed ?? 0}
                  current={v?.status === "driving" || (running && v?.status === "waiting") ? r.vehicleIndex : null}
                  result={r.phase === "done" ? r.results[e.id] : undefined}
                />
              )}
            </div>
          );
        })}
      </div>
      <div className="flex flex-wrap items-center gap-3">
        <button className="btn btn-go" onClick={r.start} disabled={running}>
          {r.phase === "idle" ? startLabel : running ? `${vehicles[r.vehicleIndex]?.name ?? ""} 지나가는 중…` : "▶ 다시 보내기"}
        </button>
        {running && (
          <button className="btn btn-sm" onClick={() => r.setFast((f) => !f)}>
            {r.fast ? "보통 속도" : "빠르게"}
          </button>
        )}
        {hint}
      </div>
    </div>
  );
}
