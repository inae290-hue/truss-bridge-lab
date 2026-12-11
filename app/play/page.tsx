"use client";
// 학생(모둠) 화면: 선생님이 정한 단계를 따라간다.
// 안내 → 설계(제한 시간, 자동 저장) → 발표 → 다 함께 시험(큰 화면 보기 + 예상) → 결과(AI 구조대)
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import TrussView from "@/components/TrussView";
import BridgeRun from "@/components/BridgeRun";
import { BigTimer, ClientOnly, MaterialGauge, MissionCard, RescuePanel, StageStepper, VehicleBadge, VehicleLadder } from "@/components/ui";
import { DECK_BARS, barKey, barLength, isDeckBar, materialUsed, type Bar } from "@/lib/bridge";
import { FAILURE_LABEL, VEHICLES, runCrossing, summarizeCrossing } from "@/lib/vehicles";
import { secondsLeft, useClassPoll, useNow, type BridgeRow } from "@/lib/session";
import { supabaseBrowser, type GroupRow } from "@/lib/supabase";
import { RESCUE_IS_MOCK, buildSnapshot, rescueProvider, type RescueMessage } from "@/lib/rescue";

export default function PlayPage() {
  return (
    <ClientOnly>
      <Play />
    </ClientOnly>
  );
}

function Play() {
  const [groupId] = useState(() => localStorage.getItem("tbl.group"));
  const [group, setGroup] = useState<GroupRow | null>(null);
  const [missing, setMissing] = useState(false);
  const [bridge, setBridge] = useState<BridgeRow | null>(null);

  useEffect(() => {
    if (!groupId) return;
    const sb = supabaseBrowser();
    (async () => {
      const { data: g } = await sb.from("groups").select("*").eq("id", groupId).maybeSingle<GroupRow>();
      if (!g) return setMissing(true);
      setGroup(g);
      await sb.from("bridges").upsert({ group_id: g.id, class_id: g.class_id }, { onConflict: "group_id", ignoreDuplicates: true });
      const { data: b } = await sb.from("bridges").select("*").eq("group_id", g.id).maybeSingle<BridgeRow>();
      setBridge(b);
    })();
  }, [groupId]);

  const { cls } = useClassPoll(group?.class_id ?? null);
  const now = useNow(500);

  if (!groupId || missing) {
    return (
      <main className="p-10 text-center space-y-4">
        <p className="text-lg">모둠 정보를 찾을 수 없어요. 학급 코드로 다시 들어와 주세요.</p>
        <Link href="/" className="btn">처음 화면으로</Link>
      </main>
    );
  }
  if (!group || !cls || !bridge) return <main className="p-10 text-center text-lg">불러오는 중…</main>;

  const left = secondsLeft(cls, now);
  const designOpen = cls.stage === "design" && (left === null || left > 0);

  return (
    <main className="flex-1 w-full max-w-7xl mx-auto px-4 py-4">
      <header className="play-head">
        <div>
          <p className="kicker">BRIDGE LAB · 교량 탐구실</p>
          <h1 className="text-3xl font-black">{group.label}</h1>
        </div>
        <StageStepper stage={cls.stage} />
      </header>

      {cls.stage === "lobby" && (
        <div className="grid lg:grid-cols-[1.3fr_1fr] gap-5 items-start">
          <MissionCard budget={Number(cls.material_budget)} minutes={cls.design_minutes} />
          <div className="panel p-5 text-center space-y-3">
            <p className="text-5xl" aria-hidden>⏳</p>
            <p className="text-xl font-bold">선생님이 시작하면 설계가 시작돼요</p>
            <p className="text-sm text-[var(--ink-soft)]">모둠원끼리 역할을 정해 두세요: 그리는 사람 · 재료 관리 · 발표하는 사람</p>
          </div>
        </div>
      )}

      {cls.stage === "design" && (
        <DesignStage
          key={bridge.group_id}
          group={group}
          initial={bridge}
          budget={Number(cls.material_budget)}
          totalSec={cls.design_minutes * 60}
          left={left}
          open={designOpen}
          onSaved={setBridge}
        />
      )}

      {cls.stage === "present" && <PresentStage group={group} bridge={bridge} budget={Number(cls.material_budget)} />}
      {cls.stage === "test" && <TestStage group={group} bridge={bridge} />}
      {cls.stage === "result" && <ResultStage group={group} bridge={bridge} budget={Number(cls.material_budget)} />}
    </main>
  );
}

// ---------------------------------------------------------------- 설계
function DesignStage({
  group,
  initial,
  budget,
  totalSec,
  left,
  open,
  onSaved,
}: {
  group: GroupRow;
  initial: BridgeRow;
  budget: number;
  totalSec: number;
  left: number | null;
  open: boolean;
  onSaved: (b: BridgeRow) => void;
}) {
  const [bars, setBars] = useState<Bar[]>(() => ensureDeck(initial.bars));
  const [reason, setReason] = useState(initial.reason);
  const [history, setHistory] = useState<Bar[][]>([]);
  const [saveState, setSaveState] = useState<"saved" | "saving" | "error">("saved");
  const [practiceKey, setPracticeKey] = useState(0);
  const [practiceBars, setPracticeBars] = useState<Bar[] | null>(null);
  const [focus, setFocus] = useState<RescueMessage | null>(null);
  const [practiceLog, setPracticeLog] = useState<{ at: string; materialUsed: number; maxDeflectionIndex: number | null; stable: boolean }[]>([]);
  const versionRef = useRef<number | null>(null);
  const firstRender = useRef(true);

  const used = materialUsed({ bars });
  const over = used > budget + 1e-9;

  // 자동 저장 (0.8초 동안 변화가 없으면)
  useEffect(() => {
    if (firstRender.current) {
      firstRender.current = false;
      return;
    }
    if (!open) return;
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setSaveState("saving");
    const t = setTimeout(async () => {
      const { data, error } = await supabaseBrowser()
        .from("bridges")
        .update({ bars, reason, updated_at: new Date().toISOString(), submitted_at: reason.trim() ? new Date().toISOString() : null })
        .eq("group_id", group.id)
        .select("*")
        .maybeSingle<BridgeRow>();
      if (error || !data) setSaveState("error");
      else {
        setSaveState("saved");
        onSaved(data);
      }
    }, 800);
    return () => clearTimeout(t);
  }, [bars, reason, open, group.id, onSaved]);

  function toggle(b: Bar) {
    if (!open || isDeckBar(b)) return;
    const k = barKey(b);
    const exists = bars.some((x) => barKey(x) === k);
    setHistory((h) => [...h.slice(-30), bars]);
    setBars(exists ? bars.filter((x) => barKey(x) !== k) : [...bars, b]);
    setFocus(null);
  }

  const snapshot = useMemo(
    () => buildSnapshot({ bars, stage: "design", groupLabel: group.label, materialBudget: budget, reason, history: practiceLog }),
    [bars, group.label, budget, reason, practiceLog],
  );
  const [messages, setMessages] = useState<RescueMessage[]>([]);
  useEffect(() => {
    let alive = true;
    const t = setTimeout(async () => {
      const m = await rescueProvider(snapshot);
      if (alive) setMessages(m);
    }, 400);
    return () => {
      alive = false;
      clearTimeout(t);
    };
  }, [snapshot]);
  const focusIdx = (focus?.targets?.elementIds ?? []).map((id) => Number(id.slice(1))).filter((n) => Number.isFinite(n));

  async function practice() {
    setPracticeBars(bars);
    setPracticeKey((k) => k + 1);
    const r = runCrossing({ bars });
    const s = summarizeCrossing(r);
    setPracticeLog((l) => [
      { at: new Date().toISOString(), materialUsed: Math.round(used * 100) / 100, maxDeflectionIndex: snapshot.analysis.maxDeflection?.index ?? null, stable: r.stable },
      ...l,
    ].slice(0, 20));
    // 기록 (AI 구조대가 설계 과정을 볼 수 있도록)
    const sb = supabaseBrowser();
    if (versionRef.current === null) {
      const { data } = await sb.from("designs").select("version").eq("group_id", group.id).order("version", { ascending: false }).limit(1);
      versionRef.current = data?.[0]?.version ?? 0;
    }
    const version = (versionRef.current ?? 0) + 1;
    versionRef.current = version;
    await sb.from("designs").insert({
      group_id: group.id,
      version,
      name: "미리 시험",
      bars,
      conditions: { loadCase: "vehicle", maxMembers: 999, budget },
      result: { ...s, practiceOnly: true },
      stable: r.stable,
    });
  }

  return (
    <div className="grid xl:grid-cols-[1fr_360px] gap-5 items-start">
      <section className="panel p-4 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="text-xl font-extrabold">
            {open ? "점 두 개를 차례로 누르면 막대가 생겨요" : "⏰ 설계 시간이 끝났어요"}
          </h2>
          <div className="flex gap-2">
            <button className="btn btn-sm" disabled={!open || !history.length} onClick={() => { setBars(history.at(-1)!); setHistory((h) => h.slice(0, -1)); }}>
              ↶ 되돌리기
            </button>
            <button className="btn btn-sm" disabled={!open || bars.length <= DECK_BARS.length} onClick={() => { setHistory((h) => [...h, bars]); setBars([...DECK_BARS]); }}>
              전부 지우기
            </button>
          </div>
        </div>
        <div className={open ? "" : "pointer-events-none opacity-80"}>
          <TrussView
            bars={bars}
            editable={open}
            onToggleBar={toggle}
            canAdd={(b) => used + barLength(b) <= budget + 1e-9}
            highlight={focusIdx}
          />
        </div>
        <p className="text-sm text-[var(--ink-soft)]">
          초록 점 = 막대를 놓을 수 있는 곳 · 빨간 점 = 이미 있는 막대(누르면 빠져요) · 가로·세로·대각선 1칸, 그리고 “두 칸 옆·한 칸 위” 같은 긴 막대도 가능해요.
        </p>

        <div className="practice">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h3 className="font-extrabold">🔧 미리 시험 (가벼운 차만)</h3>
            <span className="text-sm">무거운 차는 마지막에 다 함께 시험해요!</span>
          </div>
          {practiceBars ? (
            <BridgeRun key={practiceKey} entries={[{ id: "me", bars: practiceBars }]} vehicles={VEHICLES.slice(0, 2)} startLabel="▶ 경차·승용차 보내기" autoStart />
          ) : (
            <button className="btn btn-go" onClick={practice} disabled={over}>▶ 지금 다리로 미리 시험하기</button>
          )}
          {practiceBars && (
            <button className="btn btn-sm mt-2" onClick={practice} disabled={over}>↻ 바뀐 다리로 다시 시험</button>
          )}
        </div>
      </section>

      <aside className="space-y-4">
        <BigTimer seconds={left} total={totalSec} />
        <MaterialGauge used={used} budget={budget} />
        <div className="panel p-4 space-y-2">
          <label className="font-extrabold block" htmlFor="reason">🗝 우리 다리의 비밀 (발표용 한 줄)</label>
          <textarea
            id="reason"
            className="field"
            maxLength={300}
            value={reason}
            disabled={!open}
            onChange={(e) => setReason(e.target.value)}
            placeholder="예: 가운데가 가장 많이 처질 것 같아서 가운데에 ○○를 넣었다"
          />
          <p className="text-xs" aria-live="polite">
            {saveState === "saving" ? "저장 중…" : saveState === "error" ? "⚠ 저장하지 못했어요" : "✓ 자동 저장됨"}
            {!reason.trim() && " · 비밀을 써야 발표 준비 완료!"}
          </p>
        </div>
        <RescuePanel messages={messages} isMock={RESCUE_IS_MOCK} onFocus={setFocus} focusedId={focus?.id} />
      </aside>
    </div>
  );
}

// ---------------------------------------------------------------- 발표
function PresentStage({ group, bridge, budget }: { group: GroupRow; bridge: BridgeRow; budget: number }) {
  return (
    <div className="grid lg:grid-cols-[1.4fr_1fr] gap-5 items-start">
      <section className="panel p-4">
        <TrussView bars={bridge.bars} label={`${group.label}의 다리`} />
        <MaterialGauge used={materialUsed({ bars: bridge.bars })} budget={budget} />
      </section>
      <section className="panel p-5 space-y-3">
        <h2 className="text-2xl font-black">🎤 1분 발표</h2>
        <p className="text-lg"><b>우리 다리의 비밀:</b> {bridge.reason || "(아직 안 썼어요)"}</p>
        <ul className="list-disc pl-5 space-y-1">
          <li>어디에 어떤 모양을 넣었나요? 왜 거기인가요?</li>
          <li>재료를 어디에 아꼈나요?</li>
          <li>어떤 차까지 버틸 것 같나요?</li>
        </ul>
        <p className="text-sm text-[var(--ink-soft)]">선생님 화면에 우리 다리가 나오면 발표해요.</p>
      </section>
    </div>
  );
}

// ---------------------------------------------------------------- 다 함께 시험
function TestStage({ group, bridge }: { group: GroupRow; bridge: BridgeRow }) {
  const [pick, setPick] = useState<number | null>(null);
  const [saved, setSaved] = useState(false);
  const save = useCallback(
    async (i: number) => {
      setPick(i);
      await supabaseBrowser()
        .from("entries")
        .insert({ group_id: group.id, kind: "showdown_prediction", text: `${VEHICLES[i].name}까지 버틸 것 같다`, meta: { level: i + 1 } });
      setSaved(true);
    },
    [group.id],
  );
  return (
    <div className="grid lg:grid-cols-[1fr_1fr] gap-5 items-start">
      <section className="panel p-5 text-center space-y-3">
        <p className="text-6xl" aria-hidden>📺</p>
        <h2 className="text-3xl font-black">큰 화면을 보세요!</h2>
        <p className="text-lg">모든 모둠의 다리에 차가 동시에 지나가요.</p>
      </section>
      <section className="panel p-5 space-y-3">
        <h3 className="text-xl font-extrabold">우리 다리는 어디까지 버틸까요?</h3>
        <div className="grid grid-cols-3 gap-2">
          {VEHICLES.map((v, i) => (
            <button key={v.id} className={`pick ${pick === i ? "pick-on" : ""}`} onClick={() => save(i)} disabled={saved}>
              <VehicleBadge v={v} size={30} />
              <span>{v.name}</span>
            </button>
          ))}
        </div>
        {saved && <p className="note">예상 저장! 결과와 비교해 봐요.</p>}
        <TrussView bars={bridge.bars} compact />
      </section>
    </div>
  );
}

// ---------------------------------------------------------------- 결과
function ResultStage({ group, bridge, budget }: { group: GroupRow; bridge: BridgeRow; budget: number }) {
  const r = useMemo(() => runCrossing({ bars: bridge.bars }), [bridge.bars]);
  const snapshot = useMemo(
    () => buildSnapshot({ bars: bridge.bars, stage: "result", groupLabel: group.label, materialBudget: budget, reason: bridge.reason }),
    [bridge.bars, bridge.reason, group.label, budget],
  );
  const [messages, setMessages] = useState<RescueMessage[]>([]);
  const [focus, setFocus] = useState<RescueMessage | null>(null);
  useEffect(() => {
    Promise.resolve(rescueProvider(snapshot)).then(setMessages);
  }, [snapshot]);
  const fail = r.vehicles.find((v) => !v.passed);
  const focusIdx = (focus?.targets?.elementIds ?? []).map((id) => Number(id.slice(1)));
  return (
    <div className="grid xl:grid-cols-[1fr_380px] gap-5 items-start">
      <section className="panel p-4 space-y-3">
        <h2 className="text-2xl font-black">
          {!r.stable ? "다리가 흔들려서 첫 차부터 무너졌어요" : r.level === VEHICLES.length ? "🏆 덤프트럭까지 모두 버텼어요!" : `${VEHICLES[r.level - 1]?.name ?? "첫 차"}까지 버텼어요`}
        </h2>
        <VehicleLadder result={r} />
        <TrussView bars={bridge.bars} brokenMember={fail?.breakAt?.member ?? null} highlight={focusIdx} />
        {fail?.breakAt && (
          <p className="note note-warn">
            {fail.vehicle.name}가 지날 때 ✕ 표시한 막대가 무너졌어요 — {FAILURE_LABEL[fail.breakAt.kind]}
          </p>
        )}
      </section>
      <aside className="space-y-4">
        <RescuePanel messages={messages} isMock={RESCUE_IS_MOCK} onFocus={setFocus} focusedId={focus?.id} />
        <div className="panel p-4 text-sm space-y-1">
          <b>생각 나누기</b>
          <p>① 예상과 결과가 같았나요? ② 가장 잘 버틴 모둠 다리와 우리 다리는 무엇이 달랐나요? ③ 다시 만든다면 한 곳만 바꾼다면 어디일까요?</p>
        </div>
      </aside>
    </div>
  );
}

function ensureDeck(bars: Bar[]): Bar[] {
  const keys = new Set(bars.map(barKey));
  const missing = DECK_BARS.filter((d) => !keys.has(barKey(d)));
  return [...missing, ...bars];
}
