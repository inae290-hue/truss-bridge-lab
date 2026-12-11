"use client";
import { useState } from "react";
import TrussView from "@/components/TrussView";
import { runDesign, type Conditions } from "@/lib/bridge";
import { supabaseBrowser } from "@/lib/supabase";
import type { GroupData } from "@/lib/useGroupData";

export default function WrapStep({ data, refresh }: { data: GroupData; refresh: () => Promise<void> }) {
  const { group, designs, entries } = data;
  const final = [...entries].reverse().find((e) => e.kind === "final_reason");
  const reflection = [...entries].reverse().find((e) => e.kind === "reflection");
  const [pick, setPick] = useState<string>((final?.design_id as string) ?? designs.at(-1)?.id ?? "");
  const [reason, setReason] = useState("");
  const [refl, setRefl] = useState("");
  const [busy, setBusy] = useState(false);
  const chosen = designs.find((d) => d.id === pick);

  async function save(kind: "final_reason" | "reflection", text: string) {
    if (text.trim().length < 5) return;
    setBusy(true);
    await supabaseBrowser()
      .from("entries")
      .insert({ group_id: group.id, design_id: kind === "final_reason" ? pick : null, kind, text: text.trim() });
    if (kind === "final_reason") setReason("");
    else setRefl("");
    await refresh();
    setBusy(false);
  }

  if (!designs.length) return <p className="sheet p-5">먼저 설계를 실험해 주세요.</p>;

  return (
    <section className="grid lg:grid-cols-2 gap-5 items-start">
      <div className="sheet p-4 space-y-3">
        <h2 className="text-lg font-extrabold">최종 도안 고르기</h2>
        <select className="field" value={pick} onChange={(e) => setPick(e.target.value)}>
          {designs.map((d) => (
            <option key={d.id} value={d.id}>{d.version}번째 설계</option>
          ))}
        </select>
        {chosen && (
          <TrussView
            bars={chosen.bars}
            loadCase={(chosen.conditions as Conditions).loadCase}
            result={runDesign({ bars: chosen.bars }, chosen.conditions as Conditions)}
          />
        )}
        {final && <p className="note">저장한 근거: {final.text}</p>}
        <textarea
          className="field"
          value={reason}
          onChange={(e) => setReason(e.target.value)}
          placeholder="이 도안을 고른 이유를 삼각형 배치와 처짐 결과로 설명해 보세요."
        />
        <button className="btn btn-primary" disabled={busy || reason.trim().length < 5} onClick={() => save("final_reason", reason)}>
          최종 선택 저장
        </button>
      </div>

      <div className="space-y-4">
        <div className="sheet p-4 space-y-3">
          <h2 className="text-lg font-extrabold">개인 정리</h2>
          {reflection && <p className="note">저장한 정리: {reflection.text}</p>}
          <textarea
            className="field"
            value={refl}
            onChange={(e) => setRefl(e.target.value)}
            placeholder="① 우리 설계의 특징 ② 선택 이유 ③ AI 질문을 무엇으로 확인했는지"
          />
          <button className="btn" disabled={busy || refl.trim().length < 5} onClick={() => save("reflection", refl)}>
            정리 저장
          </button>
        </div>
        <div className="note note-warn">
          <b>가상 실험의 한계</b> — 이 결과는 모든 막대가 똑같고, 이음새가 완벽하며, 평면(2차원)이라고 가정한 이상적인
          모델의 <u>비교 자료</u>예요. 실제 스파게티는 접착 부분이 약하거나, 휘어서 꺾이거나(좌굴), 옆으로 넘어질 수 있어요.
          “덜 처진다”는 사실만으로 실제 교량이 안전하다고 할 수는 없어요.
        </div>
      </div>
    </section>
  );
}
