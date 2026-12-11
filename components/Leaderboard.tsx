"use client";
// 모둠 비교: 모둠마다 대표 다리(최종 선택, 없으면 가장 잘 버틴 설계)를 같은 차량 시험으로 비교한다.
import { useCallback, useEffect, useState } from "react";
import CrossingTest, { VehicleLadder } from "./CrossingTest";
import type { Bar } from "@/lib/bridge";
import { compareRank, crossingDeflectionIndex, runCrossing, type CrossingResult } from "@/lib/vehicles";
import { supabaseBrowser } from "@/lib/supabase";

interface Row {
  group_id: string;
  group_label: string;
  design_id: string;
  version: number;
  bars: Bar[];
  is_final: boolean;
  created_at: string;
}

interface Entry {
  groupId: string;
  label: string;
  version: number;
  bars: Bar[];
  isFinal: boolean;
  result: CrossingResult;
  rank: number;
}

export function buildRanking(rows: Row[]): Entry[] {
  const byGroup = new Map<string, Row[]>();
  for (const r of rows) byGroup.set(r.group_id, [...(byGroup.get(r.group_id) ?? []), r]);
  const picks: Omit<Entry, "rank">[] = [];
  for (const [gid, list] of byGroup) {
    const scored = list.map((r) => ({ r, res: runCrossing({ bars: r.bars }) }));
    const final = scored.find((s) => s.r.is_final);
    const best =
      final ??
      [...scored].sort((a, b) =>
        compareRank(
          { level: a.res.level, refDeflection: a.res.refDeflection, members: a.r.bars.length },
          { level: b.res.level, refDeflection: b.res.refDeflection, members: b.r.bars.length },
        ),
      )[0];
    picks.push({ groupId: gid, label: best.r.group_label, version: best.r.version, bars: best.r.bars, isFinal: !!final, result: best.res });
  }
  const key = (p: Omit<Entry, "rank">) => ({ level: p.result.level, refDeflection: p.result.refDeflection, members: p.bars.length });
  picks.sort((a, b) => compareRank(key(a), key(b)));
  const out: Entry[] = [];
  picks.forEach((p, i) => {
    const rank = i > 0 && compareRank(key(picks[i - 1]), key(p)) === 0 ? out[i - 1].rank : i + 1;
    out.push({ ...p, rank });
  });
  return out;
}

export default function Leaderboard({
  classId,
  myGroupId,
  showNumbers,
}: {
  classId: string;
  myGroupId?: string;
  showNumbers: boolean;
}) {
  const [entries, setEntries] = useState<Entry[] | null>(null);
  const [err, setErr] = useState("");
  const [go, setGo] = useState(0);
  const [open, setOpen] = useState<string | null>(null);

  const load = useCallback(async () => {
    setErr("");
    const { data, error } = await supabaseBrowser().rpc("class_leaderboard", { p_class: classId });
    if (error) {
      setErr(error.message.includes("공개") ? "선생님이 모둠 비교를 공개하면 볼 수 있어요." : "불러오지 못했어요.");
      setEntries(null);
      return;
    }
    setEntries(buildRanking((data ?? []) as Row[]));
  }, [classId]);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    load();
  }, [load]);

  if (err) return <p className="note note-rule">{err} <button className="underline ml-2" onClick={load}>다시 확인</button></p>;
  if (!entries) return <p className="text-sm">불러오는 중…</p>;
  if (!entries.length) return <p className="note">아직 실험한 모둠이 없어요.</p>;

  const maxDef = Math.max(...entries.map((e) => e.result.refDeflection ?? 0), 1e-12);

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="text-sm">
          순위 기준: ① 더 무거운 차까지 건넌 다리 → ② 같으면 승용차가 지날 때 덜 처진 다리 → ③ 그래도 같으면 막대가 적은 다리.
          모둠마다 <b>최종 선택한 다리</b>(없으면 가장 잘 버틴 설계)로 비교해요.
        </p>
        <div className="flex gap-2">
          <button className="btn btn-sm" onClick={load}>새로고침</button>
          <button className="btn btn-sm btn-pasta" onClick={() => { setOpen("all"); setGo((g) => g + 1); }}>▶ 모든 다리에 동시에 차 보내기</button>
        </div>
      </div>

      <ol className="space-y-3">
        {entries.map((e) => {
          const mine = e.groupId === myGroupId;
          const def = e.result.refDeflection;
          const expanded = open === "all" || open === e.groupId;
          return (
            <li key={e.groupId} className={`sheet p-3 ${mine ? "outline-2 outline-[var(--pasta)]" : ""}`}>
              <div className="flex flex-wrap items-center gap-3">
                <span className={`rank-badge ${e.rank <= 3 ? `rank-${e.rank}` : ""}`} aria-label={`${e.rank}위`}>{e.rank}</span>
                <div className="min-w-[7rem]">
                  <p className="font-extrabold text-lg leading-tight">
                    {e.label} {mine && <span className="chip">우리 모둠</span>}
                  </p>
                  <p className="text-xs text-[var(--ink-soft)]">
                    {e.version}번째 설계 · 막대 {e.bars.length}개 · {e.isFinal ? "최종 선택" : "가장 잘 버틴 설계"}
                  </p>
                </div>
                <div className="flex-1 min-w-[14rem] space-y-1">
                  <VehicleLadder result={e.result} />
                  <div className="flex items-center gap-2">
                    <span className="text-xs w-16 shrink-0">승용차 처짐</span>
                    <div className="flex-1 h-4 rounded-sm bar-track relative overflow-hidden">
                      {def == null ? (
                        <span className="absolute inset-0 text-[10px] px-1">흔들림</span>
                      ) : (
                        <div className="h-full bar-fill bar-a" style={{ width: `${Math.max(4, (def / maxDef) * 100)}%` }} />
                      )}
                    </div>
                    {showNumbers && def != null && <span className="text-xs tabular-nums w-8 text-right">{crossingDeflectionIndex(def)}</span>}
                  </div>
                </div>
                <button className="btn btn-sm" onClick={() => setOpen(expanded ? null : e.groupId)}>
                  {expanded ? "다리 접기" : "다리 보기"}
                </button>
              </div>
              {expanded && (
                <div className="mt-3 max-w-2xl">
                  <CrossingTest bars={e.bars} playSignal={go} />
                </div>
              )}
            </li>
          );
        })}
      </ol>
    </div>
  );
}
