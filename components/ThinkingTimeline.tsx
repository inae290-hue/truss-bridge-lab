"use client";
// 모둠의 사고 흐름: 예상 → 실험 → 해석 → AI 질문 → 판단 → 수정 → 최종 근거
import { QUESTION_TYPE_LABEL, type QuestionType } from "@/lib/ai/questions";
import type { AiTurnRow, DesignRow, EntryRow } from "@/lib/supabase";

type Item =
  | { at: string; kind: "entry"; e: EntryRow }
  | { at: string; kind: "design"; d: DesignRow }
  | { at: string; kind: "turn"; t: AiTurnRow };

const ENTRY_LABEL: Record<EntryRow["kind"], { title: string; icon: string }> = {
  vote: { title: "처음 예상 (투표)", icon: "✋" },
  prediction: { title: "실험 전 예상", icon: "✏️" },
  interpretation: { title: "결과 해석 (먼저 쓰기)", icon: "🔍" },
  revision_plan: { title: "바꿀 위치와 예상 효과", icon: "🛠" },
  final_reason: { title: "최종 선택과 근거", icon: "🏁" },
  reflection: { title: "개인 정리", icon: "📓" },
};

const DECISION_LABEL = { accept: "수용", hold: "보류", reject: "거부" } as const;

export default function ThinkingTimeline({
  designs,
  entries,
  turns,
}: {
  designs: DesignRow[];
  entries: EntryRow[];
  turns: AiTurnRow[];
}) {
  const vById = new Map(designs.map((d) => [d.id, d.version]));
  const items: Item[] = [
    ...entries.map((e) => ({ at: e.created_at, kind: "entry" as const, e })),
    ...designs.map((d) => ({ at: d.created_at, kind: "design" as const, d })),
    ...turns.map((t) => ({ at: t.created_at, kind: "turn" as const, t })),
  ].sort((a, b) => a.at.localeCompare(b.at));

  if (!items.length) return <p className="note">아직 기록이 없어요. 예상을 먼저 써 보며 시작해요.</p>;

  return (
    <ol className="timeline">
      {items.map((it) => {
        const time = new Date(it.at).toLocaleTimeString("ko-KR", { hour: "2-digit", minute: "2-digit" });
        if (it.kind === "entry") {
          const L = ENTRY_LABEL[it.e.kind];
          const v = it.e.design_id ? vById.get(it.e.design_id) : undefined;
          return (
            <li key={`e${it.e.id}`} className={`tl-item tl-${it.e.kind}`}>
              <div className="tl-head">
                <span>{L.icon} {L.title}{v ? ` · ${v}번째 설계` : ""}</span>
                <time>{time}</time>
              </div>
              <p className="tl-body">{it.e.text}</p>
            </li>
          );
        }
        if (it.kind === "design") {
          const d = it.d;
          return (
            <li key={`d${d.id}`} className="tl-item tl-design">
              <div className="tl-head">
                <span>🧪 {d.version}번째 설계 실험{d.name ? ` · ${d.name}` : ""}</span>
                <time>{time}</time>
              </div>
              <p className="tl-body">
                막대 {d.bars.length}개 ·{" "}
                {d.stable === false ? "흔들림(불안정)" : "결과 확인"}
                {d.change_count != null && d.parent_id
                  ? ` · 이전 설계에서 ${d.change_count}곳 바꿈${d.change_count > 1 ? " ⚠️ 한 번에 두 곳 이상" : ""}`
                  : ""}
              </p>
            </li>
          );
        }
        const t = it.t;
        const changed = !!t.changed_thinking?.trim();
        return (
          <li key={`t${t.id}`} className={`tl-item tl-turn ${changed ? "tl-changed" : ""}`}>
            <div className="tl-head">
              <span>
                💬 {t.source === "ai" ? "AI 질문" : "질문 카드"} ·{" "}
                {QUESTION_TYPE_LABEL[t.question_type as QuestionType] ?? t.question_type}
              </span>
              <time>{time}</time>
            </div>
            <p className="tl-body font-semibold">“{t.question}”</p>
            {t.decision ? (
              <div className="tl-decision">
                <span className={`chip chip-${t.decision}`}>{DECISION_LABEL[t.decision]}</span>
                {t.checked_location && <span className="text-sm">확인한 곳: {t.checked_location}</span>}
                {t.reason && <p className="text-sm mt-1">이유: {t.reason}</p>}
                {changed && <p className="text-sm mt-1 changed">💡 바뀐 생각: {t.changed_thinking}</p>}
              </div>
            ) : (
              <p className="text-sm opacity-70">아직 판단을 기록하지 않았어요.</p>
            )}
          </li>
        );
      })}
    </ol>
  );
}
