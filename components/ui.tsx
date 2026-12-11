"use client";
// 학생·선생님 화면이 함께 쓰는 큰 부품들
import { useEffect, useState } from "react";
import { formatClock, STAGES, type Stage } from "@/lib/session";
import { VEHICLES, type CrossingResult, type Vehicle } from "@/lib/vehicles";
import type { RescueMessage } from "@/lib/rescue";

export function StageStepper({ stage, onPick }: { stage: Stage; onPick?: (s: Stage) => void }) {
  const cur = STAGES.findIndex((s) => s.id === stage);
  return (
    <ol className="stepper" aria-label="수업 단계">
      {STAGES.map((s, i) => (
        <li key={s.id} className={`step ${i === cur ? "step-now" : i < cur ? "step-done" : ""}`}>
          {onPick ? (
            <button onClick={() => onPick(s.id)} aria-current={i === cur}>
              <span className="step-num">{i + 1}</span>
              {s.label}
            </button>
          ) : (
            <span>
              <span className="step-num">{i + 1}</span>
              {s.label}
            </span>
          )}
        </li>
      ))}
    </ol>
  );
}

export function BigTimer({ seconds, total, size = "lg" }: { seconds: number | null; total?: number; size?: "lg" | "xl" }) {
  if (seconds === null) return null;
  const urgent = seconds <= 60;
  const done = seconds <= 0;
  const pct = total ? Math.max(0, Math.min(1, seconds / total)) : null;
  return (
    <div className={`timer timer-${size} ${urgent ? "timer-urgent" : ""} ${done ? "timer-done" : ""}`} role="timer" aria-live="polite">
      <span className="timer-label">{done ? "설계 끝!" : "남은 시간"}</span>
      <span className="timer-value">{done ? "0:00" : formatClock(seconds)}</span>
      {pct !== null && (
        <span className="timer-bar">
          <span style={{ width: `${pct * 100}%` }} />
        </span>
      )}
    </div>
  );
}

export function MaterialGauge({ used, budget }: { used: number; budget: number }) {
  const pct = used / budget;
  const over = pct > 1;
  return (
    <div className={`gauge ${over ? "gauge-over" : pct > 0.85 ? "gauge-near" : ""}`} aria-label="재료 사용량">
      <div className="gauge-head">
        <span>재료</span>
        <b>
          {used.toFixed(1)} / {budget}칸
        </b>
      </div>
      <div className="gauge-track">
        <div className="gauge-fill" style={{ width: `${Math.min(100, pct * 100)}%` }} />
      </div>
      {over && <p className="gauge-msg">예산을 넘었어요! 막대를 빼야 시험에 나갈 수 있어요.</p>}
    </div>
  );
}

export function VehicleBadge({ v, size = 28 }: { v: Vehicle; size?: number }) {
  const icon: Record<string, string> = { mini: "🚙", car: "🚗", suv: "🚐", bus: "🚌", truck: "🚚", dump: "🚛" };
  return (
    <span className="vbadge" style={{ fontSize: size }} aria-hidden>
      {icon[v.id] ?? "🚗"}
    </span>
  );
}

/** 몇 번째 차까지 버텼는지 */
export function VehicleLadder({
  result,
  passed,
  current = null,
  vehicles = VEHICLES,
  compact,
}: {
  result?: CrossingResult;
  passed?: number;
  current?: number | null;
  vehicles?: Vehicle[];
  compact?: boolean;
}) {
  const p = passed ?? result?.level ?? 0;
  const failedAt = result ? (result.stable ? (result.level < vehicles.length ? result.level : -1) : 0) : -1;
  return (
    <ol className={`ladder ${compact ? "ladder-compact" : ""}`} aria-label="차량 단계">
      {vehicles.map((v, i) => {
        const state = i < p ? "pass" : i === current ? "now" : i === failedAt && result ? "fail" : "wait";
        return (
          <li key={v.id} className={`ladder-step ladder-${state}`}>
            <VehicleBadge v={v} size={compact ? 16 : 20} />
            {!compact && <span>{v.name}</span>}
            <span className="ladder-mark">{state === "pass" ? "✓" : state === "fail" ? "✕" : ""}</span>
          </li>
        );
      })}
    </ol>
  );
}

export function RescuePanel({
  messages,
  isMock,
  onFocus,
  focusedId,
}: {
  messages: RescueMessage[];
  isMock: boolean;
  onFocus?: (m: RescueMessage | null) => void;
  focusedId?: string | null;
}) {
  const [open, setOpen] = useState(true);
  const icon = { warning: "⚠️", hint: "💡", question: "❓", praise: "👏" } as const;
  return (
    <section className="rescue" aria-label="AI 구조대">
      <header className="rescue-head">
        <span className="rescue-logo" aria-hidden>🛟</span>
        <b>AI 구조대</b>
        {isMock && <span className="rescue-tag">연습용</span>}
        <button className="ml-auto text-sm underline" onClick={() => setOpen((o) => !o)}>
          {open ? "접기" : "펼치기"}
        </button>
      </header>
      {open && (
        <div className="rescue-body">
          {messages.length === 0 ? (
            <p className="text-sm opacity-70">지금은 특별히 알려 줄 게 없어요. 계속 설계해 보세요!</p>
          ) : (
            <ul className="space-y-2">
              {messages.map((m) => (
                <li key={m.id}>
                  <button
                    className={`rescue-msg rescue-${m.level} ${focusedId === m.id ? "rescue-focus" : ""}`}
                    onClick={() => onFocus?.(focusedId === m.id ? null : m)}
                    disabled={!m.targets?.elementIds?.length}
                  >
                    <span className="rescue-icon" aria-hidden>{icon[m.level]}</span>
                    <span>
                      <b>{m.title}</b>
                      <span className="block text-sm">{m.text}</span>
                      {m.targets?.elementIds?.length ? (
                        <span className="block text-xs opacity-70 mt-1">{focusedId === m.id ? "그림에서 반짝이는 곳 ✓" : "눌러서 그림에서 보기"}</span>
                      ) : null}
                    </span>
                  </button>
                </li>
              ))}
            </ul>
          )}
        </div>
      )}
    </section>
  );
}

export function MissionCard({ budget, minutes, big }: { budget: number; minutes: number; big?: boolean }) {
  return (
    <section className={`mission ${big ? "mission-big" : ""}`}>
      <p className="mission-kicker">오늘의 미션</p>
      <h2 className="mission-title">
        <span className="hl">{minutes}분</span> 안에, 재료 <span className="hl">{budget}칸</span>으로
        <br />
        덤프트럭까지 버티는 다리를 만들어라!
      </h2>
      <ol className="mission-rules">
        <li>
          <span className="rule-icon">①</span>
          <span><b>상판은 이미 놓여 있어요.</b> 점 두 개를 차례로 누르면 막대가 생겨요.</span>
        </li>
        <li>
          <span className="rule-icon">②</span>
          <span><b>재료는 한정!</b> 긴 막대일수록 재료를 많이 써요.</span>
        </li>
        <li>
          <span className="rule-icon">③</span>
          <span><b>“우리 다리의 비밀”</b>을 한 줄로 써 두고, 끝나면 발표해요.</span>
        </li>
        <li>
          <span className="rule-icon">④</span>
          <span><b>마지막엔 모든 모둠 다리에</b> 🚙🚗🚐🚌🚚🚛 가 동시에 지나가요. 약한 다리는 무너져요!</span>
        </li>
      </ol>
    </section>
  );
}

/** 마운트 이후에만 렌더 (localStorage·시간 등 브라우저 값 사용 화면) */
export function ClientOnly({ children }: { children: React.ReactNode }) {
  const [ok, setOk] = useState(false);
  // eslint-disable-next-line react-hooks/set-state-in-effect
  useEffect(() => setOk(true), []);
  return ok ? <>{children}</> : null;
}
