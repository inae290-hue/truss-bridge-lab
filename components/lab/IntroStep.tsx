"use client";
import { useState } from "react";
import TrussView from "@/components/TrussView";
import CompareBars from "@/components/CompareBars";
import { runDesign, TEMPLATES } from "@/lib/bridge";
import { supabaseBrowser } from "@/lib/supabase";
import { classConditions, type GroupData } from "@/lib/useGroupData";

export default function IntroStep({
  data,
  refresh,
  onNext,
}: {
  data: GroupData;
  refresh: () => Promise<void>;
  onNext: () => void;
}) {
  const { cls, group, entries } = data;
  const cond = classConditions(cls);
  const vote = [...entries].reverse().find((e) => e.kind === "vote");
  const [choice, setChoice] = useState<"가" | "나" | null>(null);
  const [reason, setReason] = useState("");
  const [busy, setBusy] = useState(false);

  const A = TEMPLATES.pratt;
  const B = TEMPLATES.howe;

  async function save() {
    if (!choice || reason.trim().length < 2) return;
    setBusy(true);
    await supabaseBrowser()
      .from("entries")
      .insert({ group_id: group.id, kind: "vote", text: `도안 ${choice}이(가) 덜 처질 것 같다. ${reason.trim()}`, meta: { choice } });
    await refresh();
    setBusy(false);
  }

  const rA = vote ? runDesign(A.design, cond) : null;
  const rB = vote ? runDesign(B.design, cond) : null;

  return (
    <section className="space-y-5">
      <div className="sheet p-4">
        <h2 className="text-xl font-extrabold">오늘의 질문</h2>
        <p className="text-lg mt-1">“실험 결과와 AI의 질문을 참고해 우리 교량을 어떻게 개선할까?”</p>
        <div className="note note-rule mt-3">
          <b>AI 사용 규칙</b> — ① 우리 생각을 <u>먼저 쓴다</u> ② AI는 한 번에 <u>한 질문</u>만 한다 ③ AI 말은 그림과 자료로
          확인하고 수용·보류·거부를 정한다
        </div>
      </div>

      <div className="sheet p-4">
        <h3 className="font-extrabold">막대 수는 같고(21개) 배치만 다른 두 도안이에요. 어느 쪽이 덜 처질까요?</h3>
        <div className="grid md:grid-cols-2 gap-4 mt-3">
          <TrussView bars={A.design.bars} loadCase={cond.loadCase} label={`${A.name} · ${A.hint}`} tone="a" result={rA} />
          <TrussView bars={B.design.bars} loadCase={cond.loadCase} label={`${B.name} · ${B.hint}`} tone="b" result={rB} />
        </div>

        {!vote ? (
          <div className="mt-4 space-y-3">
            <div className="seg" role="group" aria-label="투표">
              {(["가", "나"] as const).map((c) => (
                <button key={c} aria-pressed={choice === c} onClick={() => setChoice(c)}>
                  도안 {c}이 덜 처진다
                </button>
              ))}
            </div>
            <textarea
              className="field"
              placeholder="왜 그렇게 생각했나요? (예: 대각선이 가운데 쪽으로 …)"
              value={reason}
              onChange={(e) => setReason(e.target.value)}
            />
            <button className="btn btn-primary" disabled={!choice || reason.trim().length < 2 || busy} onClick={save}>
              투표하고 결과 보기
            </button>
          </div>
        ) : (
          <div className="mt-4 space-y-3">
            <p className="note">우리 모둠의 예상: {vote.text}</p>
            <CompareBars
              items={[
                { label: A.name, result: rA, tone: "a" },
                { label: B.name, result: rB, tone: "b" },
              ]}
              loadCase={cond.loadCase}
              showNumbers={cls.show_numbers}
            />
            <p className="text-sm">
              빨간 선이 무게를 올렸을 때 처진 모양이에요(두 그림은 같은 배율). 예상과 같았나요? 이유는 다음 활동에서 찾아봐요.
            </p>
            <button className="btn btn-pasta" onClick={onNext}>우리 교량 설계하러 가기 →</button>
          </div>
        )}
      </div>
    </section>
  );
}
