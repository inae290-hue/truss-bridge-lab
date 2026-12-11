"use client";
import { useState } from "react";
import CrossingTest from "@/components/CrossingTest";
import CompareBars from "@/components/CompareBars";
import { LOAD_CASE_LABEL, pointLabel, type Conditions } from "@/lib/bridge";
import { runCrossing } from "@/lib/vehicles";
import { QUESTION_TYPE_LABEL, type QuestionType } from "@/lib/ai/questions";
import { supabaseBrowser, type AiTurnRow } from "@/lib/supabase";
import type { GroupData } from "@/lib/useGroupData";

const LOCATIONS = [
  "A안 그림에서 가장 많이 내려간 곳",
  "B안 그림에서 가장 많이 내려간 곳",
  "비교 막대",
  "두 설계의 막대 배치가 다른 곳",
  "우리가 먼저 쓴 해석",
];

export default function CompareStep({
  data,
  refresh,
  onDesign,
}: {
  data: GroupData;
  refresh: () => Promise<void>;
  onDesign: () => void;
}) {
  const { cls, group, designs, entries, turns } = data;
  const n = designs.length;
  const [aId, setAId] = useState<string>(designs[n - 2]?.id ?? "");
  const [bId, setBId] = useState<string>(designs[n - 1]?.id ?? "");
  const [markA, setMarkA] = useState<string | null>(null);
  const [markB, setMarkB] = useState<string | null>(null);
  const [text, setText] = useState("");
  const [rewriting, setRewriting] = useState(false);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");

  if (n < 2) {
    return (
      <section className="sheet p-5 max-w-xl">
        <p>비교하려면 설계를 두 번 이상 실험해야 해요. (지금 {n}번)</p>
        <button className="btn btn-pasta mt-3" onClick={onDesign}>설계·실험하러 가기</button>
      </section>
    );
  }

  const A = designs.find((d) => d.id === aId)!;
  const B = designs.find((d) => d.id === bId)!;
  const condA = A.conditions as Conditions;
  const condB = B.conditions as Conditions;
  const rA = runCrossing({ bars: A.bars });
  const rB = runCrossing({ bars: B.bars });
  const sameCond = condA.loadCase === condB.loadCase;

  const pairEntries = entries.filter(
    (e) => e.kind === "interpretation" && e.meta?.a === A.id && e.meta?.b === B.id,
  );
  const interp = pairEntries.at(-1) ?? null;
  const pairTurns = turns.filter((t) => t.design_id === A.id && t.compare_design_id === B.id);
  const pending = pairTurns.find((t) => !t.decision) ?? null;
  const showWrite = !interp || rewriting;

  async function saveInterp() {
    if (text.trim().length < 5) return;
    setBusy(true);
    await supabaseBrowser()
      .from("entries")
      .insert({
        group_id: group.id,
        design_id: B.id,
        kind: "interpretation",
        text: text.trim(),
        meta: { a: A.id, b: B.id, markA, markB },
      });
    setText("");
    setRewriting(false);
    await refresh();
    setBusy(false);
  }

  async function askAI() {
    if (!interp) return;
    setBusy(true);
    setErr("");
    try {
      const { data: s } = await supabaseBrowser().auth.getSession();
      const res = await fetch("/api/ai/question", {
        method: "POST",
        headers: { "content-type": "application/json", authorization: `Bearer ${s.session?.access_token ?? ""}` },
        body: JSON.stringify({ groupId: group.id, designAId: A.id, designBId: B.id, entryId: interp.id }),
      });
      if (!res.ok) throw new Error((await res.json().catch(() => ({}))).error ?? "질문을 받지 못했어요");
      await refresh();
    } catch (e) {
      setErr(e instanceof Error ? e.message : "질문을 받지 못했어요");
    } finally {
      setBusy(false);
    }
  }

  const opts = designs.map((d) => (
    <option key={d.id} value={d.id}>
      {d.version}번째 설계{d.stable === false ? " (흔들림)" : ""}
    </option>
  ));

  return (
    <section className="space-y-5">
      <div className="sheet p-4 space-y-3">
        <div className="flex flex-wrap gap-3 items-center">
          <label className="text-sm font-bold" style={{ color: "var(--tone-a)" }}>
            A안 <select className="field inline-block w-auto ml-1" value={aId} onChange={(e) => { setAId(e.target.value); setMarkA(null); }}>{opts}</select>
          </label>
          <label className="text-sm font-bold" style={{ color: "var(--tone-b)" }}>
            B안 <select className="field inline-block w-auto ml-1" value={bId} onChange={(e) => { setBId(e.target.value); setMarkB(null); }}>{opts}</select>
          </label>
        </div>
        {sameCond ? (
          <p className="note note-ok">✔ 두 결과는 같은 조건({LOAD_CASE_LABEL[condA.loadCase]}, 같은 막대, 같은 배율)에서 나왔어요.</p>
        ) : (
          <p className="note note-warn">
            ⚠ 두 결과의 조건이 달라요 (A: {LOAD_CASE_LABEL[condA.loadCase]} / B: {LOAD_CASE_LABEL[condB.loadCase]}). 공정한 비교인지 생각해 보세요.
          </p>
        )}
        <p className="text-sm font-bold">승용차가 지날 때 가장 많이 내려앉은 곳을 그림에서 눌러 표시해 보세요.</p>
        <div className="grid md:grid-cols-2 gap-4">
          <CrossingTest key={`a-${A.id}`} bars={A.bars} label={`A안 · ${A.version}번째`} tone="a" markable mark={markA} onMark={setMarkA} />
          <CrossingTest key={`b-${B.id}`} bars={B.bars} label={`B안 · ${B.version}번째`} tone="b" markable mark={markB} onMark={setMarkB} />
        </div>
        <CompareBars
          items={[
            { label: "A안", result: rA, tone: "a" },
            { label: "B안", result: rB, tone: "b" },
          ]}
          showNumbers={cls.show_numbers}
        />
      </div>

      <div className="grid lg:grid-cols-2 gap-5 items-start">
        <div className="sheet p-4 space-y-3">
          <h3 className="font-extrabold">① 우리 해석 먼저 쓰기</h3>
          {interp && !rewriting && (
            <>
              <p className="tl-body bg-[#fbf8f1] p-3 rounded">{interp.text}</p>
              <button className="btn btn-sm" onClick={() => { setRewriting(true); setText(interp.text); }}>
                생각을 고쳐 쓰기
              </button>
            </>
          )}
          {showWrite && (
            <>
              <textarea
                className="field"
                value={text}
                onChange={(e) => setText(e.target.value)}
                placeholder="어느 쪽이 더 무거운 차까지 건넜나요? 어느 쪽이 더 처졌고, 어디가 가장 많이 내려갔나요? 왜 그런지 막대 배치(삼각형, 높이, 대각선 방향 등)로 설명해 보세요."
              />
              <p className="text-xs opacity-70">
                표시한 곳 — A안: {pointLabel(markA)} / B안: {pointLabel(markB)}
              </p>
              <button className="btn btn-primary" disabled={text.trim().length < 5 || busy} onClick={saveInterp}>
                해석 저장
              </button>
            </>
          )}
        </div>

        <div className="sheet p-4 space-y-3">
          <h3 className="font-extrabold">② AI 질문 받고 자료로 확인하기</h3>
          {!interp && <p className="note note-rule">해석을 먼저 써야 질문을 받을 수 있어요.</p>}
          {pairTurns.filter((t) => t.decision).map((t) => (
            <DoneTurn key={t.id} t={t} />
          ))}
          {pending ? (
            <DecisionForm turn={pending} refresh={refresh} />
          ) : (
            <button className="btn btn-pasta" disabled={!interp || busy || rewriting} onClick={askAI}>
              {busy ? "질문을 고르는 중…" : pairTurns.length ? "새 해석으로 질문 하나 더 받기" : "질문 하나 받기"}
            </button>
          )}
          {err && <p className="note note-warn">{err}</p>}
          {pairTurns.length > 0 && !pending && (
            <p className="text-sm">
              생각이 바뀌었다면 ①에서 해석을 고쳐 쓰고, 설계·실험에서 <b>한 곳만</b> 고쳐 다시 실험해 봐요.
            </p>
          )}
        </div>
      </div>
    </section>
  );
}

function DoneTurn({ t }: { t: AiTurnRow }) {
  const label = { accept: "수용", hold: "보류", reject: "거부" }[t.decision!];
  return (
    <div className="border border-[var(--line)] rounded p-2 text-sm">
      <p className="font-semibold">“{t.question}”</p>
      <p className="mt-1">
        <span className={`chip chip-${t.decision}`}>{label}</span>
        {t.reason}
      </p>
    </div>
  );
}

function DecisionForm({ turn, refresh }: { turn: AiTurnRow; refresh: () => Promise<void> }) {
  const [decision, setDecision] = useState<"accept" | "hold" | "reject" | null>(null);
  const [loc, setLoc] = useState(LOCATIONS[0]);
  const [reason, setReason] = useState("");
  const [changed, setChanged] = useState("");
  const [busy, setBusy] = useState(false);

  async function save() {
    if (!decision || reason.trim().length < 2) return;
    setBusy(true);
    await supabaseBrowser()
      .from("ai_turns")
      .update({
        decision,
        checked_location: loc,
        reason: reason.trim(),
        changed_thinking: changed.trim() || null,
        decided_at: new Date().toISOString(),
      })
      .eq("id", turn.id);
    await refresh();
    setBusy(false);
  }

  return (
    <div className="space-y-3">
      <div className="rounded p-3 bg-[#eef3fa] border-2 border-[var(--tone-a)]">
        <p className="text-xs font-bold opacity-70">
          {turn.source === "ai" ? "AI 질문" : "질문 카드"} · {QUESTION_TYPE_LABEL[turn.question_type as QuestionType] ?? ""}
        </p>
        <p className="text-lg font-bold mt-1">{turn.question}</p>
      </div>
      <p className="text-sm">그림과 비교 막대를 다시 보고, 이 질문(제안)을 어떻게 할지 정해요.</p>
      <div className="seg" role="group" aria-label="판단">
        {(["accept", "hold", "reject"] as const).map((d) => (
          <button key={d} aria-pressed={decision === d} onClick={() => setDecision(d)}>
            {{ accept: "수용", hold: "보류", reject: "거부" }[d]}
          </button>
        ))}
      </div>
      <label className="block text-sm font-bold">
        확인한 자료 위치
        <select className="field mt-1" value={loc} onChange={(e) => setLoc(e.target.value)}>
          {LOCATIONS.map((l) => <option key={l}>{l}</option>)}
        </select>
      </label>
      <label className="block text-sm font-bold">
        이유 (꼭 써요)
        <textarea className="field mt-1" value={reason} onChange={(e) => setReason(e.target.value)} placeholder="자료에서 무엇을 확인했나요?" />
      </label>
      <label className="block text-sm font-bold">
        바뀐 생각 (있으면)
        <textarea className="field mt-1" value={changed} onChange={(e) => setChanged(e.target.value)} placeholder="처음 생각과 달라진 점" />
      </label>
      <button className="btn btn-primary" disabled={!decision || reason.trim().length < 2 || busy} onClick={save}>
        판단 기록하기
      </button>
    </div>
  );
}
