"use client";
// 선생님 큰 화면(프로젝터): 단계마다 한 가지만 크게 보여 준다.
import { useMemo, useState } from "react";
import TrussView from "@/components/TrussView";
import BridgeRun from "@/components/BridgeRun";
import { useShowRunner } from "@/components/useShowRunner";
import { BigTimer, MaterialGauge, MissionCard, StageStepper, VehicleBadge, VehicleLadder } from "@/components/ui";
import { DECK_BARS, materialUsed, type Bar } from "@/lib/bridge";
import { FAILURE_LABEL, VEHICLES, compareRank, crossingDeflectionIndex, runCrossing, type CrossingResult } from "@/lib/vehicles";
import { secondsLeft, useClassBridges, useNow, type GroupBridge, type Stage } from "@/lib/session";
import { supabaseBrowser, type ClassRow } from "@/lib/supabase";

export default function RunView({ cls, setCls }: { cls: ClassRow; setCls: (c: ClassRow) => void }) {
  const { items, reload } = useClassBridges(cls.id, cls.stage === "design" || cls.stage === "lobby" ? 3000 : 0);
  const now = useNow(500);
  const left = secondsLeft(cls, now);
  const budget = Number(cls.material_budget);

  async function setStage(stage: Stage, minutes?: number) {
    const { data, error } = await supabaseBrowser().rpc("set_class_stage", { p_class: cls.id, p_stage: stage, p_minutes: minutes ?? null });
    if (!error && data) setCls(data as ClassRow);
    reload();
  }

  return (
    <div className="run w-full space-y-5">
      <div className="run-top">
        <div className="run-code">
          <span>학급 코드</span>
          <b>{cls.code}</b>
        </div>
        <StageStepper stage={cls.stage} onPick={(s) => setStage(s)} />
      </div>

      {cls.stage === "lobby" && <LobbyRun cls={cls} setCls={setCls} items={items} onStart={() => setStage("design")} />}
      {cls.stage === "design" && (
        <DesignRun
          cls={cls}
          items={items}
          left={left}
          budget={budget}
          onExtend={() => setStage("design", 1)}
          onEnd={async () => {
            const { data } = await supabaseBrowser().rpc("end_design_now", { p_class: cls.id });
            if (data) setCls(data as ClassRow);
          }}
          onNext={() => setStage("present")}
        />
      )}
      {cls.stage === "present" && <PresentRun cls={cls} setCls={setCls} items={items} budget={budget} onNext={() => setStage("test")} />}
      {cls.stage === "test" && <TestRun items={items} budget={budget} onNext={() => setStage("result")} />}
      {cls.stage === "result" && (
        <ResultRun
          items={items}
          budget={budget}
          onRestart={async () => {
            if (!confirm("모든 모둠의 다리를 빈 상판으로 되돌리고 처음부터 시작할까요?")) return;
            await supabaseBrowser().rpc("reset_class_bridges", { p_class: cls.id });
            await setStage("lobby");
          }}
        />
      )}
    </div>
  );
}

// ---------------------------------------------------------------- 1. 안내
const SQUARE: Bar[] = [...DECK_BARS, ...[1, 2, 3, 4, 5].map((x) => [x, 0, x, 1] as Bar), ...[1, 2, 3, 4].map((x) => [x, 1, x + 1, 1] as Bar), [0, 0, 1, 1], [5, 1, 6, 0]];
const SQUARE_WITH_TRI: Bar[] = [...SQUARE, [1, 1, 2, 0], [2, 1, 3, 0], [3, 0, 4, 1], [4, 0, 5, 1]];

function LobbyRun({ cls, setCls, items, onStart }: { cls: ClassRow; setCls: (c: ClassRow) => void; items: GroupBridge[]; onStart: () => void }) {
  const [showWarmup, setShowWarmup] = useState(false);
  async function patch(p: Partial<ClassRow>) {
    const { data } = await supabaseBrowser().from("classes").update(p).eq("id", cls.id).select("*").single<ClassRow>();
    if (data) setCls(data);
  }
  return (
    <div className="grid xl:grid-cols-[1.5fr_1fr] gap-5 items-start">
      <div className="space-y-5">
        <MissionCard budget={Number(cls.material_budget)} minutes={cls.design_minutes} big />
        <section className="panel p-4 space-y-3">
          <div className="flex items-center justify-between gap-2">
            <h3 className="text-xl font-extrabold">워밍업: 네모 다리 vs 세모를 넣은 다리</h3>
            <button className="btn btn-sm" onClick={() => setShowWarmup((s) => !s)}>{showWarmup ? "닫기" : "보여 주기"}</button>
          </div>
          {showWarmup && (
            <BridgeRun
              columns={2}
              entries={[
                { id: "sq", bars: SQUARE },
                { id: "tri", bars: SQUARE_WITH_TRI },
              ]}
              labels={{ sq: "네모 칸만 있는 다리", tri: "네모 칸마다 대각선 하나" }}
              vehicles={VEHICLES.slice(0, 1)}
              startLabel="▶ 두 다리에 경차 보내기"
              hint={<span className="text-sm">왜 한쪽만 무너졌을까요? 나머지는 여러분이 설계해요!</span>}
            />
          )}
        </section>
      </div>
      <aside className="space-y-4">
        <section className="panel p-4 space-y-3">
          <h3 className="font-extrabold">수업 설정</h3>
          <label className="flex items-center justify-between gap-3">
            <span>설계 시간</span>
            <span className="flex items-center gap-2">
              <input className="field w-20 text-right" type="number" min={1} max={60} value={cls.design_minutes} onChange={(e) => patch({ design_minutes: Math.max(1, Math.min(60, Number(e.target.value) || 10)) })} />
              분
            </span>
          </label>
          <label className="flex items-center justify-between gap-3">
            <span>재료 예산</span>
            <span className="flex items-center gap-2">
              <input className="field w-20 text-right" type="number" min={6} max={200} value={Number(cls.material_budget)} onChange={(e) => patch({ material_budget: Math.max(6, Math.min(200, Number(e.target.value) || 36)) })} />
              칸
            </span>
          </label>
          <button className="btn btn-go w-full text-lg" onClick={onStart}>▶ 설계 시작 ({cls.design_minutes}분)</button>
        </section>
        <GroupStatus items={items} budget={Number(cls.material_budget)} title="들어온 모둠" />
      </aside>
    </div>
  );
}

// ---------------------------------------------------------------- 2. 설계
export function DesignRun({
  cls,
  items,
  left,
  budget,
  onExtend,
  onEnd,
  onNext,
}: {
  cls: ClassRow;
  items: GroupBridge[];
  left: number | null;
  budget: number;
  onExtend: () => void;
  onEnd: () => void;
  onNext: () => void;
}) {
  const done = left !== null && left <= 0;
  return (
    <div className="space-y-5">
      <div className="grid lg:grid-cols-[1fr_auto] gap-5 items-center">
        <BigTimer seconds={left} total={cls.design_minutes * 60} size="xl" />
        <div className="flex flex-col gap-2">
          <button className="btn" onClick={onExtend}>+1분</button>
          {!done && <button className="btn" onClick={onEnd}>지금 끝내기</button>}
          <button className={`btn ${done ? "btn-go" : ""}`} onClick={onNext}>발표하러 가기 →</button>
        </div>
      </div>
      <div className="grid sm:grid-cols-2 xl:grid-cols-3 gap-4">
        {items.map(({ group, bridge }) => {
          const bars = bridge?.bars ?? DECK_BARS;
          const used = materialUsed({ bars });
          return (
            <div key={group.id} className="panel p-3 space-y-2">
              <div className="flex items-center justify-between">
                <b className="text-xl">{group.label}</b>
                <span className={`chip ${bridge?.reason ? "chip-ok" : ""}`}>{bridge?.reason ? "비밀 작성 ✓" : "설계 중…"}</span>
              </div>
              <TrussView bars={bars} compact />
              <MaterialGauge used={used} budget={budget} />
            </div>
          );
        })}
        {items.length === 0 && <p className="panel p-4">아직 들어온 모둠이 없어요. 학급 코드를 알려 주세요.</p>}
      </div>
    </div>
  );
}

// ---------------------------------------------------------------- 3. 발표
function PresentRun({ cls, setCls, items, budget, onNext }: { cls: ClassRow; setCls: (c: ClassRow) => void; items: GroupBridge[]; budget: number; onNext: () => void }) {
  const idx = Math.min(cls.present_index, Math.max(0, items.length - 1));
  const cur = items[idx];
  async function go(i: number) {
    const { data } = await supabaseBrowser().from("classes").update({ present_index: i }).eq("id", cls.id).select("*").single<ClassRow>();
    if (data) setCls(data);
  }
  if (!cur) return <p className="panel p-5">발표할 모둠이 없어요.</p>;
  const bars = cur.bridge?.bars ?? DECK_BARS;
  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-2">
        {items.map((it, i) => (
          <button key={it.group.id} className={`chip chip-btn ${i === idx ? "chip-on" : ""}`} onClick={() => go(i)}>{it.group.label}</button>
        ))}
      </div>
      <div className="grid xl:grid-cols-[1.6fr_1fr] gap-5 items-start">
        <section className="panel p-4">
          <TrussView bars={bars} label={<span className="text-3xl font-black">{cur.group.label}</span>} />
        </section>
        <section className="panel p-5 space-y-4">
          <p className="kicker">우리 다리의 비밀</p>
          <p className="text-3xl font-black leading-snug">“{cur.bridge?.reason || "…"}”</p>
          <MaterialGauge used={materialUsed({ bars })} budget={budget} />
          <p className="text-sm text-[var(--ink-soft)]">듣는 모둠: 이 다리는 어디까지 버틸까요? 손가락으로 예상해 봐요!</p>
          <div className="flex gap-2">
            <button className="btn" disabled={idx === 0} onClick={() => go(idx - 1)}>← 이전</button>
            {idx < items.length - 1 ? (
              <button className="btn btn-go" onClick={() => go(idx + 1)}>다음 모둠 →</button>
            ) : (
              <button className="btn btn-go" onClick={onNext}>🚗 다 함께 시험하러 가기</button>
            )}
          </div>
        </section>
      </div>
    </div>
  );
}

// ---------------------------------------------------------------- 4. 다 함께 시험
function rankItems(items: GroupBridge[], budget: number) {
  const scored = items.map((it) => {
    const bars = it.bridge?.bars ?? DECK_BARS;
    const used = materialUsed({ bars });
    const result = runCrossing({ bars });
    const overBudget = used > budget + 1e-9;
    return { ...it, bars, used, result, overBudget, level: overBudget ? 0 : result.level };
  });
  const key = (s: (typeof scored)[number]) => ({ level: s.level, material: s.used, refDeflection: s.result.refDeflection });
  scored.sort((x, y) => compareRank(key(x), key(y)));
  let rank = 0;
  return scored.map((s, i) => {
    if (i === 0 || compareRank(key(scored[i - 1]), key(s)) !== 0) rank = i + 1;
    return { ...s, rank };
  });
}

export function TestRun({ items, budget, onNext }: { items: GroupBridge[]; budget: number; onNext: () => void }) {
  // 예산을 넘은 다리는 시험에 나가지 못한다(상판만으로 시험)
  const entries = useMemo(
    () =>
      items.map((it) => {
        const bars = it.bridge?.bars ?? DECK_BARS;
        return { id: it.group.id, bars: materialUsed({ bars }) > budget + 1e-9 ? DECK_BARS : bars };
      }),
    [items, budget],
  );
  const r = useShowRunner(entries);
  const running = r.phase === "banner" || r.phase === "driving";
  const v = VEHICLES[r.vehicleIndex];
  return (
    <div className="space-y-4">
      <div className="showdown-head">
        {r.phase === "idle" && <h2 className="text-4xl font-black">모든 다리에 차가 동시에 지나가요!</h2>}
        {running && v && (
          <div className="banner" key={v.id}>
            <VehicleBadge v={v} size={56} />
            <div>
              <p className="kicker">{r.vehicleIndex + 1}번째 차</p>
              <p className="text-5xl font-black">{v.name}</p>
            </div>
            <div className="weight" aria-label="무게">
              {Array.from({ length: VEHICLES.length }).map((_, i) => (
                <span key={i} className={i <= r.vehicleIndex ? "on" : ""} />
              ))}
              <small>무게</small>
            </div>
          </div>
        )}
        {r.phase === "done" && <h2 className="text-4xl font-black">🏁 시험 끝!</h2>}
        <div className="flex gap-2 ml-auto">
          <button className="btn btn-go text-lg" onClick={r.start} disabled={running}>{r.phase === "idle" ? "▶ 출발!" : running ? "달리는 중…" : "▶ 다시"}</button>
          {running && <button className="btn" onClick={() => r.setFast((f) => !f)}>{r.fast ? "보통" : "빠르게"}</button>}
          {r.phase === "done" && <button className="btn btn-primary text-lg" onClick={onNext}>결과 발표 →</button>}
        </div>
      </div>

      <div className={`showdown-grid count-${Math.min(entries.length, 8)}`}>
        {items.map((it) => {
          const view = r.views[it.group.id];
          const over = materialUsed({ bars: it.bridge?.bars ?? DECK_BARS }) > budget + 1e-9;
          const out = view?.status === "collapsed";
          return (
            <div key={it.group.id} className={`lane ${out ? "lane-out" : ""}`}>
              <div className="lane-head">
                <b>{it.group.label}</b>
                {over && <span className="chip chip-warn">재료 초과 → 실격</span>}
                {out && view?.failedOn && <span className="chip chip-warn">{view.failedOn.name}에서 무너짐</span>}
                {view?.status === "passed-all" && r.phase === "done" && <span className="chip chip-ok">완주!</span>}
              </div>
              <TrussView
                bars={entries.find((e) => e.id === it.group.id)!.bars}
                compact
                disp={view?.disp}
                vehicle={view?.vehicle}
                brokenMember={view?.brokenMember}
                collapseT={view?.collapseT ?? 0}
              />
              <VehicleLadder compact passed={view?.passed ?? 0} current={running && !out ? r.vehicleIndex : null} />
            </div>
          );
        })}
      </div>
    </div>
  );
}

// ---------------------------------------------------------------- 5. 결과
export function ResultRun({ items, budget, onRestart }: { items: GroupBridge[]; budget: number; onRestart: () => void }) {
  const ranked = useMemo(() => rankItems(items, budget), [items, budget]);
  const podium = ranked.slice(0, 3);
  return (
    <div className="space-y-5">
      <div className="podium">
        {[1, 0, 2].map((i) => {
          const p = podium[i];
          if (!p) return <div key={i} />;
          return (
            <div key={p.group.id} className={`podium-col podium-${i + 1}`}>
              <span className="podium-rank">{p.rank}</span>
              <b className="text-2xl">{p.group.label}</b>
              <TrussView bars={p.bars} compact />
              <p className="text-lg font-bold">{levelText(p.result, p.overBudget)}</p>
              <p className="text-sm">재료 {p.used.toFixed(1)}칸</p>
            </div>
          );
        })}
      </div>
      <section className="panel p-4">
        <table className="rank-table">
          <thead>
            <tr><th>순위</th><th>모둠</th><th>버틴 차</th><th>재료</th><th>승용차 처짐</th><th>무너진 이유</th><th>우리 다리의 비밀</th></tr>
          </thead>
          <tbody>
            {ranked.map((s) => {
              const fail = s.result.vehicles.find((v) => !v.passed);
              return (
                <tr key={s.group.id}>
                  <td className="text-2xl font-black">{s.rank}</td>
                  <td className="font-bold">{s.group.label}</td>
                  <td><VehicleLadder compact result={s.overBudget ? undefined : s.result} passed={s.level} /></td>
                  <td>{s.used.toFixed(1)}칸{s.overBudget && " (초과)"}</td>
                  <td>{s.result.refDeflection != null ? crossingDeflectionIndex(s.result.refDeflection) : "—"}</td>
                  <td className="text-sm">{s.overBudget ? "재료 초과" : !s.result.stable ? "흔들리는 구조" : fail?.breakAt ? FAILURE_LABEL[fail.breakAt.kind] : "완주"}</td>
                  <td className="text-sm">{s.bridge?.reason}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
        <p className="text-sm text-[var(--ink-soft)] mt-2">순위: ① 더 무거운 차까지 버팀 → ② 재료를 적게 씀 → ③ 덜 처짐. 처짐은 예시 다리 = 100 기준.</p>
      </section>
      <section className="panel p-4 grid md:grid-cols-[1fr_auto] gap-4 items-center">
        <div>
          <b>생각 나누기</b> — 1등 다리와 우리 다리는 무엇이 달랐나요? 무너진 막대는 왜 그 막대였을까요?
          <p className="text-sm text-[var(--ink-soft)]">각 모둠 화면에서 AI 구조대가 무너진 곳을 짚어 주고 질문해요.</p>
        </div>
        <button className="btn" onClick={onRestart}>↻ 새 수업 시작</button>
      </section>
    </div>
  );
}

function levelText(r: CrossingResult, over: boolean) {
  if (over) return "재료 초과";
  if (!r.stable) return "흔들려서 무너짐";
  if (r.level === VEHICLES.length) return "🏆 덤프트럭 완주";
  return r.level ? `${VEHICLES[r.level - 1].name}까지` : "첫 차에서 무너짐";
}

function GroupStatus({ items, title }: { items: GroupBridge[]; budget: number; title: string }) {
  return (
    <section className="panel p-4">
      <h3 className="font-extrabold mb-2">{title} ({items.length})</h3>
      <div className="flex flex-wrap gap-2">
        {items.map((it) => (
          <span key={it.group.id} className="chip chip-ok">{it.group.label}</span>
        ))}
        {!items.length && <span className="text-sm opacity-70">아직 없어요</span>}
      </div>
    </section>
  );
}
