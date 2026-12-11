"use client";
// 차량 통과 시험: 경차 → 덤프트럭이 차례로 건너며, 다리가 견디지 못하는 차에서 멈춘다.
import { useEffect, useMemo, useRef, useState } from "react";
import TrussView, { type DispMap } from "./TrussView";
import type { Bar } from "@/lib/bridge";
import {
  REFERENCE_VEHICLE,
  VEHICLES,
  crossingPositions,
  prepareCrossing,
  runCrossing,
  snapshotAt,
  type CrossingResult,
  type Snapshot,
  type Vehicle,
} from "@/lib/vehicles";

type Frame = { vi: number; snap: Snapshot; failed?: "member" | "sag" };

function toDisp(nodeIds: string[], s: Snapshot): DispMap {
  const m: DispMap = new Map();
  nodeIds.forEach((id, k) => m.set(id, { ux: s.ux[k], uy: s.uy[k] }));
  return m;
}

/** 기준 차(승용차)가 지날 때 가장 많이 처진 순간 */
export function referenceFrame(bars: Bar[]) {
  const setup = prepareCrossing({ bars });
  if (!setup.stable) return null;
  let best: Snapshot | null = null;
  let bestVal = -1;
  for (const x of crossingPositions(REFERENCE_VEHICLE)) {
    const s = snapshotAt(setup.inf, REFERENCE_VEHICLE, x);
    const m = Math.max(...s.uy.map((u) => -u));
    if (m > bestVal) {
      bestVal = m;
      best = s;
    }
  }
  return best ? { disp: toDisp(setup.inf.nodeIds, best), frontX: best.frontX } : null;
}

export default function CrossingTest({
  bars,
  label,
  tone,
  autoPlay = false,
  playSignal,
  onDone,
  markable,
  mark,
  onMark,
  highlightAdded,
  highlightRemoved,
}: {
  bars: Bar[];
  label?: string;
  tone?: "a" | "b" | "plain";
  autoPlay?: boolean;
  playSignal?: number; // 바뀌면 처음부터 다시 재생 (두 다리를 동시에 출발시킬 때)
  onDone?: (r: CrossingResult) => void;
  markable?: boolean;
  mark?: string | null;
  onMark?: (p: string) => void;
  highlightAdded?: Bar[];
  highlightRemoved?: Bar[];
}) {
  const key = bars.map((b) => b.join(",")).join("|");
  const setup = useMemo(() => prepareCrossing({ bars }), [key]); // eslint-disable-line react-hooks/exhaustive-deps
  const result = useMemo(() => runCrossing({ bars }), [key]); // eslint-disable-line react-hooks/exhaustive-deps
  const ref = useMemo(() => referenceFrame(bars), [key]); // eslint-disable-line react-hooks/exhaustive-deps

  const [mode, setMode] = useState<"idle" | "playing" | "done">("idle");
  const [frame, setFrame] = useState<Frame | null>(null);
  const [fast, setFast] = useState(false);
  const raf = useRef<number | null>(null);
  const fastRef = useRef(fast);
  useEffect(() => {
    fastRef.current = fast;
  }, [fast]);

  function stop() {
    if (raf.current) cancelAnimationFrame(raf.current);
    raf.current = null;
  }

  function play() {
    if (!setup.stable) return;
    stop();
    const inf = setup.inf;
    let vi = 0;
    let pi = 0;
    let positions = crossingPositions(VEHICLES[0]);
    let last = performance.now();
    let acc = 0;
    let pause = 0;
    setMode("playing");
    const tick = (now: number) => {
      const dt = now - last;
      last = now;
      if (pause > 0) {
        pause -= dt;
        raf.current = requestAnimationFrame(tick);
        return;
      }
      acc += dt * (fastRef.current ? 3 : 1);
      const msPerStep = 32;
      while (acc >= msPerStep) {
        acc -= msPerStep;
        const v = VEHICLES[vi];
        const r = result.vehicles[vi];
        const x = positions[pi];
        const snap = snapshotAt(inf, v, x);
        const failing = r.breakAt && x >= r.breakAt.frontX - 1e-9;
        if (failing) {
          setFrame({ vi, snap: snapshotAt(inf, v, r.breakAt!.frontX), failed: r.breakAt!.kind });
          setMode("done");
          stop();
          onDone?.(result);
          return;
        }
        setFrame({ vi, snap });
        pi++;
        if (pi >= positions.length) {
          vi++;
          pi = 0;
          if (vi >= VEHICLES.length) {
            setMode("done");
            stop();
            onDone?.(result);
            return;
          }
          positions = crossingPositions(VEHICLES[vi]);
          pause = 350;
          break;
        }
      }
      raf.current = requestAnimationFrame(tick);
    };
    raf.current = requestAnimationFrame(tick);
  }

  function skip() {
    stop();
    if (!setup.stable) return;
    const fail = result.vehicles.findIndex((r) => !r.passed);
    if (fail >= 0) {
      const r = result.vehicles[fail];
      setFrame({ vi: fail, snap: snapshotAt(setup.inf, VEHICLES[fail], r.breakAt!.frontX), failed: r.breakAt!.kind });
    } else {
      setFrame(null);
    }
    setMode("done");
    onDone?.(result);
  }

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    if (autoPlay) play();
    return stop;
  }, [key]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    if (playSignal) play();
  }, [playSignal]); // eslint-disable-line react-hooks/exhaustive-deps

  // ---------- 그림에 넘길 값 ----------
  let disp: DispMap | null = null;
  let vehicle: { v: Vehicle; frontX: number } | null = null;
  let broken: number | null = null;
  let sag = false;
  if (setup.stable && frame && mode !== "idle") {
    disp = toDisp(setup.inf.nodeIds, frame.snap);
    vehicle = { v: VEHICLES[frame.vi], frontX: frame.snap.frontX };
    if (frame.failed === "member") broken = frame.snap.worstMember;
    if (frame.failed === "sag") sag = true;
  } else if (ref && (mode === "idle" || (mode === "done" && !frame))) {
    disp = ref.disp;
    vehicle = { v: REFERENCE_VEHICLE, frontX: ref.frontX };
  }

  const status = (() => {
    if (!setup.stable) return null;
    if (mode === "idle") return `${REFERENCE_VEHICLE.name}가 지날 때 가장 많이 처진 순간이에요. ▶를 누르면 차들이 차례로 건너요.`;
    if (mode === "playing" && frame) return `${VEHICLES[frame.vi].name}가 건너는 중…`;
    if (mode === "done") {
      const f = result.vehicles.find((r) => !r.passed);
      const head = result.level ? `${VEHICLES[result.level - 1].name}까지 통과!` : "첫 차도 통과하지 못했어요.";
      if (!f) return `🏆 ${head} 모든 차가 건넜어요.`;
      return `${head} ${f.vehicle.name}가 지날 때 ${
        f.breakAt!.kind === "member" ? "막대 하나가 견디지 못하고 부러졌어요(✕ 표시)." : "다리가 처짐 한계선보다 많이 내려앉았어요."
      }`;
    }
    return null;
  })();

  return (
    <div className="space-y-2">
      <TrussView
        bars={bars}
        label={label}
        tone={tone}
        disp={disp}
        vehicle={vehicle}
        brokenMember={broken}
        sagFail={sag}
        showLimit={setup.stable}
        unstableText={setup.stable ? null : setup.reason}
        markable={markable && mode !== "playing"}
        mark={mark}
        onMark={onMark}
        highlightAdded={highlightAdded}
        highlightRemoved={highlightRemoved}
      />
      {setup.stable && (
        <>
          <VehicleLadder result={result} current={mode === "playing" ? frame?.vi ?? 0 : null} revealed={mode === "done"} />
          <div className="flex flex-wrap items-center gap-2">
            <button className="btn btn-sm btn-pasta" onClick={play} disabled={mode === "playing"}>
              {mode === "idle" ? "▶ 차 보내기" : "▶ 다시 보기"}
            </button>
            {mode === "playing" && (
              <>
                <button className="btn btn-sm" onClick={() => setFast((f) => !f)} aria-pressed={fast}>
                  {fast ? "보통 속도" : "빠르게"}
                </button>
                <button className="btn btn-sm" onClick={skip}>결과 바로 보기</button>
              </>
            )}
          </div>
          {status && <p className="text-sm" role="status">{status}</p>}
        </>
      )}
    </div>
  );
}

/** 차량 사다리: 어디까지 통과했는지 */
export function VehicleLadder({
  result,
  current = null,
  revealed = true,
}: {
  result: CrossingResult;
  current?: number | null;
  revealed?: boolean;
}) {
  return (
    <ol className="ladder" aria-label="차량 통과 단계">
      {VEHICLES.map((v, i) => {
        const r = result.vehicles[i];
        const done = revealed || (current !== null && i < current);
        const state = !result.stable ? "fail" : !done ? (current === i ? "now" : "wait") : r?.passed ? "pass" : i === result.level ? "fail" : "skip";
        return (
          <li key={v.id} className={`ladder-step ladder-${state}`}>
            <span className="ladder-icon" aria-hidden>
              {state === "pass" ? "✓" : state === "fail" ? "✕" : state === "now" ? "▶" : "·"}
            </span>
            <span>{v.name}</span>
          </li>
        );
      })}
    </ol>
  );
}
