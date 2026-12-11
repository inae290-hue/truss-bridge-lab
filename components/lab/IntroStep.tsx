"use client";
import { useState } from "react";
import TrussView from "@/components/TrussView";
import CrossingTest from "@/components/CrossingTest";
import CompareBars from "@/components/CompareBars";
import { TEMPLATES } from "@/lib/bridge";
import { runCrossing } from "@/lib/vehicles";
import { supabaseBrowser } from "@/lib/supabase";
import type { GroupData } from "@/lib/useGroupData";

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
  const vote = [...entries].reverse().find((e) => e.kind === "vote");
  const [choice, setChoice] = useState<"가" | "나" | null>(null);
  const [reason, setReason] = useState("");
  const [busy, setBusy] = useState(false);
  const [go, setGo] = useState(0);
  const [finished, setFinished] = useState(0);

  const A = TEMPLATES.pratt;
  const B = TEMPLATES.howe;

  async function save() {
    if (!choice || reason.trim().length < 2) return;
    setBusy(true);
    await supabaseBrowser()
      .from("entries")
      .insert({ group_id: group.id, kind: "vote", text: `도안 ${choice}이(가) 더 잘 버틸 것 같다. ${reason.trim()}`, meta: { choice } });
    await refresh();
    setBusy(false);
    setGo((g) => g + 1);
  }

  return (
    <section className="space-y-5">
      <div className="sheet p-4">
        <h2 className="text-xl font-extrabold">오늘의 질문</h2>
        <p className="text-lg mt-1">“실험 결과와 AI의 질문을 참고해 우리 교량을 어떻게 개선할까?”</p>
        <div className="note note-rule mt-3">
          <b>AI 사용 규칙</b> — ① 우리 생각을 <u>먼저 쓴다</u> ② AI는 한 번에 <u>한 질문</u>만 한다 ③ AI 말은 그림과 자료로
          확인하고 수용·보류·거부를 정한다
        </div>
        <div className="note mt-3">
          <b>차량 통과 시험</b> — 경차 → 승용차 → SUV → 버스 → 트럭 → 덤프트럭 순서로 점점 무거운 차가 지나가요. 막대가
          부러지거나, 다리가 <u>처짐 한계선</u>보다 많이 내려앉으면 그 차는 통과 실패예요.
        </div>
      </div>

      <div className="sheet p-4">
        <h3 className="font-extrabold">막대 수는 같고(21개) 배치만 다른 두 다리예요. 어느 쪽이 더 잘 버틸까요?</h3>
        {!vote ? (
          <>
            <div className="grid md:grid-cols-2 gap-4 mt-3">
              <TrussView bars={A.design.bars} label={`${A.name} · ${A.hint}`} tone="a" />
              <TrussView bars={B.design.bars} label={`${B.name} · ${B.hint}`} tone="b" />
            </div>
            <div className="mt-4 space-y-3">
              <div className="seg" role="group" aria-label="투표">
                {(["가", "나"] as const).map((c) => (
                  <button key={c} aria-pressed={choice === c} onClick={() => setChoice(c)}>
                    도안 {c}이 더 잘 버틴다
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
                투표하고 차 보내기
              </button>
            </div>
          </>
        ) : (
          <div className="mt-3 space-y-4">
            <p className="note">우리 모둠의 예상: {vote.text}</p>
            <div className="flex gap-2">
              <button className="btn btn-pasta" onClick={() => setGo((g) => g + 1)}>▶ 두 다리에 동시에 차 보내기</button>
            </div>
            <div className="grid md:grid-cols-2 gap-4">
              <CrossingTest bars={A.design.bars} label={`${A.name} · ${A.hint}`} tone="a" playSignal={go} onDone={() => setFinished((f) => f + 1)} />
              <CrossingTest bars={B.design.bars} label={`${B.name} · ${B.hint}`} tone="b" playSignal={go} onDone={() => setFinished((f) => f + 1)} />
            </div>
            {finished >= 2 && (
              <>
                <CompareBars
                  items={[
                    { label: A.name, result: runCrossing(A.design), tone: "a" },
                    { label: B.name, result: runCrossing(B.design), tone: "b" },
                  ]}
                  showNumbers={cls.show_numbers}
                />
                <p className="text-sm">
                  두 다리는 같은 차까지 건넜지만, 내려앉은 정도는 달라요. 예상과 같았나요? 이유는 다음 활동에서 찾아봐요.
                </p>
                <button className="btn btn-pasta" onClick={onNext}>우리 다리 설계하러 가기 →</button>
              </>
            )}
          </div>
        )}
      </div>
    </section>
  );
}
