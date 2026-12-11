"use client";
// 수업 진행 상태(단계·타이머)와 모둠 다리를 주기적으로 읽어 오는 훅
import { useCallback, useEffect, useRef, useState } from "react";
import { supabaseBrowser, type ClassRow, type GroupRow } from "./supabase";
import type { Bar } from "./bridge";

export type Stage = "lobby" | "design" | "present" | "test" | "result";

export const STAGES: { id: Stage; label: string; short: string }[] = [
  { id: "lobby", label: "미션 안내", short: "안내" },
  { id: "design", label: "설계 시간", short: "설계" },
  { id: "present", label: "설계 발표", short: "발표" },
  { id: "test", label: "다 함께 시험", short: "시험" },
  { id: "result", label: "결과와 생각 나누기", short: "결과" },
];

export interface BridgeRow {
  group_id: string;
  class_id: string;
  bars: Bar[];
  reason: string;
  submitted_at: string | null;
  updated_at: string;
}

export interface GroupBridge {
  group: GroupRow;
  bridge: BridgeRow | null;
}

/** 남은 설계 시간(초). 시간이 없으면 null */
export function secondsLeft(cls: Pick<ClassRow, "design_ends_at">, now = Date.now()): number | null {
  if (!cls.design_ends_at) return null;
  return Math.max(0, Math.round((new Date(cls.design_ends_at).getTime() - now) / 1000));
}

export function formatClock(sec: number): string {
  const m = Math.floor(sec / 60);
  const s = sec % 60;
  return `${m}:${String(s).padStart(2, "0")}`;
}

/** 1초마다 바뀌는 현재 시각 */
export function useNow(intervalMs = 1000) {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), intervalMs);
    return () => clearInterval(t);
  }, [intervalMs]);
  return now;
}

/** 학급 정보를 주기적으로 다시 읽는다 (선생님이 단계를 바꾸면 학생 화면이 따라감) */
export function useClassPoll(classId: string | null, intervalMs = 2000) {
  const [cls, setCls] = useState<ClassRow | null>(null);
  const load = useCallback(async () => {
    if (!classId) return;
    const { data } = await supabaseBrowser().from("classes").select("*").eq("id", classId).maybeSingle<ClassRow>();
    if (data) setCls(data);
  }, [classId]);
  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    load();
    const t = setInterval(load, intervalMs);
    return () => clearInterval(t);
  }, [load, intervalMs]);
  return { cls, reload: load, setCls };
}

/** 선생님용: 학급의 모든 모둠과 다리 */
export function useClassBridges(classId: string | null, intervalMs = 3000) {
  const [items, setItems] = useState<GroupBridge[]>([]);
  const busy = useRef(false);
  const load = useCallback(async () => {
    if (!classId || busy.current) return;
    busy.current = true;
    const sb = supabaseBrowser();
    const [{ data: groups }, { data: bridges }] = await Promise.all([
      sb.from("groups").select("*").eq("class_id", classId).order("label").returns<GroupRow[]>(),
      sb.from("bridges").select("*").eq("class_id", classId).returns<BridgeRow[]>(),
    ]);
    busy.current = false;
    const byGroup = new Map((bridges ?? []).map((b) => [b.group_id, b]));
    const list = (groups ?? [])
      .map((g) => ({ group: g, bridge: byGroup.get(g.id) ?? null }))
      .sort((a, b) => a.group.label.localeCompare(b.group.label, "ko", { numeric: true }));
    setItems(list);
  }, [classId]);
  useEffect(() => {
     
    load();
    if (!intervalMs) return;
    const t = setInterval(load, intervalMs);
    return () => clearInterval(t);
  }, [load, intervalMs]);
  return { items, reload: load };
}
