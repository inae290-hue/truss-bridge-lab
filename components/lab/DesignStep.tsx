"use client";
import { useMemo, useState } from "react";
import TrussView from "@/components/TrussView";
import CompareBars from "@/components/CompareBars";
import {
  barKey,
  diffDesigns,
  runDesign,
  TEMPLATES,
  type Bar,
} from "@/lib/bridge";
import { supabaseBrowser, type DesignRow } from "@/lib/supabase";
import { classConditions, type GroupData } from "@/lib/useGroupData";

const ROLES = ["조작", "분석", "기록"];

export default function DesignStep({
  data,
  refresh,
  onCompare,
}: {
  data: GroupData;
  refresh: () => Promise<void>;
  onCompare: () => void;
}) {
  const { cls, group, designs } = data;
  const cond = classConditions(cls);
  const latest = designs.at(-1) ?? null;

  // base: 수정의 출발점이 되는 저장된 설계 / templateKey: 도안에서 새로 시작
  const [baseId, setBaseId] = useState<string | null>(latest?.id ?? null);
  const [templateKey, setTemplateKey] = useState<string | null>(null);
  const base = designs.find((d) => d.id === baseId) ?? null;
  const [bars, setBars] = useState<Bar[]>(latest ? latest.bars : []);
  const [history, setHistory] = useState<Bar[][]>([]);
  const [plan, setPlan] = useState("");
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState("");
  const [justRan, setJustRan] = useState<DesignRow | null>(null);

  const mode: "pick" | "new" | "revise" = base ? "revise" : templateKey ? "new" : "pick";
  const planOk = plan.trim().length >= 5;
  const editorLocked = mode === "revise" && !planOk;
  const diff = useMemo(() => (base ? diffDesigns({ bars: base.bars }, { bars }) : null), [base, bars]);
  const nextVersion = (designs.at(-1)?.version ?? 0) + 1;
  const role = (n: number) => ROLES.map((_, i) => ROLES[(i + n) % 3]);

  function startFrom(key: string) {
    setTemplateKey(key);
    setBaseId(null);
    setBars(TEMPLATES[key].design.bars);
    setHistory([]);
    setJustRan(null);
  }
  function reviseFrom(d: DesignRow) {
    setBaseId(d.id);
    setTemplateKey(null);
    setBars(d.bars);
    setHistory([]);
    setJustRan(null);
  }

  function toggle(bar: Bar) {
    setMsg("");
    const k = barKey(bar);
    const exists = bars.some((b) => barKey(b) === k);
    if (!exists && bars.length >= cond.maxMembers) {
      setMsg(`막대는 최대 ${cond.maxMembers}개까지 쓸 수 있어요. 다른 막대를 먼저 빼 보세요.`);
      return;
    }
    setHistory((h) => [...h, bars]);
    setBars(exists ? bars.filter((b) => barKey(b) !== k) : [...bars, bar]);
  }

  async function run() {
    if (!planOk) return;
    setBusy(true);
    setMsg("");
    const sb = supabaseBrowser();
    const result = runDesign({ bars }, cond);
    const { data: d, error } = await sb
      .from("designs")
      .insert({
        group_id: group.id,
        version: nextVersion,
        parent_id: base?.id ?? null,
        name: templateKey ? TEMPLATES[templateKey].name + "에서 시작" : "",
        bars,
        conditions: cond,
        result,
        stable: result.stable,
        change_count: diff ? diff.changeCount : null,
      })
      .select("*")
      .single<DesignRow>();
    if (error || !d) {
      setMsg("저장하지 못했어요. 다시 눌러 주세요.");
      setBusy(false);
      return;
    }
    await sb.from("entries").insert({
      group_id: group.id,
      design_id: d.id,
      kind: mode === "revise" ? "revision_plan" : "prediction",
      text: plan.trim(),
    });
    setPlan("");
    setJustRan(d);
    setBaseId(d.id);
    setTemplateKey(null);
    setHistory([]);
    await refresh();
    setBusy(false);
  }

  // ---------- 화면 ----------
  if (mode === "pick") {
    return (
      <section className="space-y-4">
        <h2 className="text-xl font-extrabold">어디서 시작할까요?</h2>
        <div className="grid sm:grid-cols-2 gap-4">
          {Object.entries(TEMPLATES).map(([k, t]) => (
            <button key={k} className="sheet p-3 text-left hover:outline-2 hover:outline-[var(--pasta)]" onClick={() => startFrom(k)}>
              <TrussView bars={t.design.bars} loadCase={cond.loadCase} label={`${t.name} · ${t.hint}`} />
            </button>
          ))}
        </div>
      </section>
    );
  }

  const justResult = justRan ? runDesign({ bars: justRan.bars }, cond) : null;
  const parentOfJust = justRan?.parent_id ? designs.find((d) => d.id === justRan.parent_id) : null;

  return (
    <section className="grid lg:grid-cols-[1fr_320px] gap-5 items-start">
      <div className="space-y-4">
        {justRan && justResult ? (
          <div className="sheet p-4 space-y-3">
            <h2 className="text-lg font-extrabold">{justRan.version}번째 설계 실험 결과</h2>
            <div className="grid md:grid-cols-2 gap-3">
              {parentOfJust && (
                <TrussView
                  bars={parentOfJust.bars}
                  loadCase={cond.loadCase}
                  result={runDesign({ bars: parentOfJust.bars }, cond)}
                  label={`바꾸기 전 (${parentOfJust.version}번째)`}
                  tone="a"
                />
              )}
              <TrussView bars={justRan.bars} loadCase={cond.loadCase} result={justResult} label={`이번 (${justRan.version}번째)`} tone="b" />
            </div>
            {parentOfJust && (
              <CompareBars
                items={[
                  { label: "전", result: runDesign({ bars: parentOfJust.bars }, cond), tone: "a" },
                  { label: "후", result: justResult, tone: "b" },
                ]}
                loadCase={cond.loadCase}
                showNumbers={cls.show_numbers}
              />
            )}
            <p className="note">예상과 달라도 결과를 그대로 기록해요. 이제 결과를 비교하고 우리 해석을 먼저 써 봐요.</p>
            <div className="flex flex-wrap gap-2">
              <button className="btn btn-primary" onClick={onCompare}>비교하고 해석 쓰기 →</button>
              <button className="btn" onClick={() => setJustRan(null)}>이 설계에서 또 고치기</button>
            </div>
          </div>
        ) : (
          <div className="sheet p-4 space-y-3">
            <div className="flex flex-wrap justify-between items-baseline gap-2">
              <h2 className="text-lg font-extrabold">
                {mode === "revise" ? `${base!.version}번째 설계 고치기` : `${TEMPLATES[templateKey!].name}에서 새로 시작`}
              </h2>
              <span className={`text-sm font-bold ${bars.length > cond.maxMembers ? "text-[var(--deflect)]" : ""}`}>
                막대 {bars.length} / {cond.maxMembers}
              </span>
            </div>

            <label className="block">
              <span className="text-sm font-bold">
                {mode === "revise" ? "① 바꿀 위치와 예상 효과를 먼저 써요" : "① 실험 전에 예상을 먼저 써요"}
              </span>
              <textarea
                className="field mt-1"
                value={plan}
                onChange={(e) => setPlan(e.target.value)}
                placeholder={
                  mode === "revise"
                    ? "예: 가운데 아래쪽 대각선 방향을 바꾸면, 가운데가 덜 내려갈 것 같다. 왜냐하면 …"
                    : "예: 이 도안은 가운데가 가장 많이 내려갈 것 같다. 왜냐하면 …"
                }
              />
            </label>

            <div className={editorLocked ? "opacity-40 pointer-events-none" : ""} aria-disabled={editorLocked}>
              <p className="text-sm font-bold">② 점 두 개를 차례로 누르면 막대가 생기고, 있던 막대는 빠져요 (이웃한 점끼리만)</p>
              <TrussView
                bars={bars}
                loadCase={cond.loadCase}
                editable
                onToggleBar={toggle}
                highlightAdded={diff?.added}
                highlightRemoved={diff?.removed}
              />
            </div>
            {editorLocked && <p className="note note-rule">먼저 쓰기: 바꿀 위치와 예상 효과를 쓰면 설계를 고칠 수 있어요.</p>}
            {msg && <p className="note note-warn">{msg}</p>}
            {diff && diff.changeCount > 1 && (
              <p className="note note-warn">
                지금 {diff.changeCount}곳을 바꿨어요. 한 번에 한 요소만 바꿔야 무엇이 효과가 있었는지 알 수 있어요(변인 통제).
              </p>
            )}
            {diff && diff.changeCount === 1 && <p className="note note-ok">한 곳만 바꿨어요. 공정하게 비교할 수 있어요.</p>}

            <div className="flex flex-wrap gap-2">
              <button className="btn btn-pasta" disabled={!planOk || busy || (diff?.changeCount === 0)} onClick={run}>
                {busy ? "실험 중…" : "③ 같은 조건으로 가상 실험 하기"}
              </button>
              <button className="btn" disabled={!history.length} onClick={() => { setBars(history.at(-1)!); setHistory((h) => h.slice(0, -1)); }}>
                되돌리기
              </button>
            </div>
            {diff?.changeCount === 0 && mode === "revise" && <p className="text-xs opacity-70">아직 바뀐 막대가 없어요.</p>}
          </div>
        )}
      </div>

      <aside className="space-y-4">
        <div className="sheet p-3">
          <h3 className="font-extrabold text-sm mb-1">이번 실험 역할 (돌아가며)</h3>
          <div className="flex gap-2 text-sm">
            {role(nextVersion).map((r, i) => (
              <span key={r} className="chip">{["①", "②", "③"][i]} {r}</span>
            ))}
          </div>
        </div>
        <div className="sheet p-3">
          <h3 className="font-extrabold text-sm mb-2">우리 설계 목록</h3>
          {designs.length === 0 && <p className="text-sm opacity-70">아직 실험한 설계가 없어요.</p>}
          <ul className="space-y-1">
            {designs.map((d) => (
              <li key={d.id} className="flex items-center justify-between gap-2 text-sm">
                <span>
                  {d.version}번째 {d.stable === false ? "· 흔들림" : ""}
                  {d.change_count != null && d.parent_id ? ` · ${d.change_count}곳 바꿈` : ""}
                </span>
                <button className="btn btn-sm" onClick={() => reviseFrom(d)}>여기서 고치기</button>
              </li>
            ))}
          </ul>
          <details className="mt-3">
            <summary className="text-sm font-bold cursor-pointer">도안에서 새로 시작하기</summary>
            <div className="flex flex-wrap gap-1 mt-2">
              {Object.entries(TEMPLATES).map(([k, t]) => (
                <button key={k} className="btn btn-sm" onClick={() => startFrom(k)}>{t.name}</button>
              ))}
            </div>
          </details>
        </div>
        {designs.length >= 2 && (
          <div className="sheet p-3 text-sm">
            <b>🚩 도전 과제</b> — 막대를 1개 줄이고도 처짐이 크게 늘지 않는 설계를 찾을 수 있을까요?
          </div>
        )}
      </aside>
    </section>
  );
}
