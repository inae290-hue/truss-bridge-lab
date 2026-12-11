"use client";
import { useEffect, useState } from "react";
import Link from "next/link";
import { useGroupData } from "@/lib/useGroupData";
import { LOAD_CASE_LABEL } from "@/lib/bridge";
import IntroStep from "@/components/lab/IntroStep";
import DesignStep from "@/components/lab/DesignStep";
import CompareStep from "@/components/lab/CompareStep";
import WrapStep from "@/components/lab/WrapStep";
import ThinkingTimeline from "@/components/ThinkingTimeline";
import Leaderboard from "@/components/Leaderboard";

const TABS = [
  { id: "intro", label: "도입" },
  { id: "design", label: "설계·실험" },
  { id: "compare", label: "비교·AI 질문" },
  { id: "wrap", label: "정리" },
  { id: "rank", label: "모둠 비교" },
  { id: "flow", label: "우리 생각 흐름" },
] as const;
type TabId = (typeof TABS)[number]["id"];

export default function LabPage() {
  const [groupId, setGroupId] = useState<string | null>(null);
  const [ready, setReady] = useState(false);
  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setGroupId(localStorage.getItem("tbl.group"));
    setReady(true);
  }, []);
  const { data, state, refresh } = useGroupData(ready ? groupId : null);
  const [tab, setTab] = useState<TabId>("intro");

  if (!ready || (state === "loading" && groupId)) {
    return <main className="p-10 text-center">불러오는 중…</main>;
  }
  if (!data) {
    return (
      <main className="p-10 text-center space-y-4">
        <p>모둠 정보를 찾을 수 없어요. 학급 코드로 다시 들어와 주세요.</p>
        <Link href="/" className="btn">처음 화면으로</Link>
      </main>
    );
  }

  const { cls, group } = data;

  return (
    <main className="flex-1 w-full max-w-6xl mx-auto px-4 py-5">
      <header className="flex flex-wrap items-end justify-between gap-3 mb-3">
        <div>
          <p className="text-xs font-bold text-[var(--ink-soft)]">구조대 브릿지랩 · {cls.title}</p>
          <h1 className="text-2xl font-black">{group.label}의 교량 실험실</h1>
        </div>
        <div className="sheet px-3 py-2 text-sm" aria-label="공통 시험 조건">
          <b>공통 시험 조건</b> · {LOAD_CASE_LABEL[cls.load_case]} · 막대 최대 {cls.max_members}개 · 같은 스파게티 면
        </div>
      </header>

      <nav className="flex overflow-x-auto border-b-2 border-[var(--line)] mb-5" role="tablist">
        {TABS.map((t, i) => (
          <button key={t.id} role="tab" aria-selected={tab === t.id} className="tab" onClick={() => setTab(t.id)}>
            {t.id !== "flow" && t.id !== "rank" && <span className="num">{i + 1}</span>}
            {t.label}
          </button>
        ))}
      </nav>

      {tab === "intro" && <IntroStep data={data} refresh={refresh} onNext={() => setTab("design")} />}
      {tab === "design" && <DesignStep data={data} refresh={refresh} onCompare={() => setTab("compare")} />}
      {tab === "compare" && <CompareStep data={data} refresh={refresh} onDesign={() => setTab("design")} />}
      {tab === "wrap" && <WrapStep data={data} refresh={refresh} />}
      {tab === "rank" && (
        <section>
          <h2 className="text-xl font-extrabold mb-3">어느 모둠 다리가 가장 잘 버틸까요?</h2>
          <Leaderboard classId={cls.id} myGroupId={group.id} showNumbers={cls.show_numbers} />
        </section>
      )}
      {tab === "flow" && (
        <section className="max-w-3xl">
          <h2 className="text-xl font-extrabold mb-1">우리 모둠의 생각 흐름</h2>
          <p className="text-sm text-[var(--ink-soft)] mb-4">
            예상 → 실험 → 해석 → 질문 → 판단 → 수정 순서로 기록이 쌓여요. 노란 띠는 생각이 바뀐 곳이에요.
          </p>
          <ThinkingTimeline designs={data.designs} entries={data.entries} turns={data.turns} />
        </section>
      )}
    </main>
  );
}
