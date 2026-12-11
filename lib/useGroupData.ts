"use client";
import { useCallback, useEffect, useState } from "react";
import {
  supabaseBrowser,
  type AiTurnRow,
  type ClassRow,
  type DesignRow,
  type EntryRow,
  type GroupRow,
} from "@/lib/supabase";
import type { Conditions } from "@/lib/bridge";

export interface GroupData {
  group: GroupRow;
  cls: ClassRow;
  designs: DesignRow[];
  entries: EntryRow[];
  turns: AiTurnRow[];
}

export function classConditions(cls: ClassRow): Conditions {
  return { loadCase: cls.load_case, maxMembers: cls.max_members };
}

/** 한 모둠의 자료 전체를 읽는다 (학생: 자기 모둠, 교사: 학급의 모둠 — RLS가 구분) */
export async function loadGroupData(groupId: string): Promise<GroupData | null> {
  const sb = supabaseBrowser();
  const { data: group } = await sb.from("groups").select("*").eq("id", groupId).maybeSingle<GroupRow>();
  if (!group) return null;
  const [cls, designs, entries, turns] = await Promise.all([
    sb.from("classes").select("*").eq("id", group.class_id).maybeSingle<ClassRow>(),
    sb.from("designs").select("*").eq("group_id", groupId).order("version").returns<DesignRow[]>(),
    sb.from("entries").select("*").eq("group_id", groupId).order("created_at").returns<EntryRow[]>(),
    sb.from("ai_turns").select("*").eq("group_id", groupId).order("created_at").returns<AiTurnRow[]>(),
  ]);
  if (!cls.data) return null;
  return {
    group,
    cls: cls.data,
    designs: designs.data ?? [],
    entries: entries.data ?? [],
    turns: turns.data ?? [],
  };
}

export function useGroupData(groupId: string | null) {
  const [data, setData] = useState<GroupData | null>(null);
  const [state, setState] = useState<"loading" | "ready" | "missing">("loading");

  const refresh = useCallback(async () => {
    if (!groupId) {
      setState("missing");
      return;
    }
    const d = await loadGroupData(groupId);
    setData(d);
    setState(d ? "ready" : "missing");
  }, [groupId]);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    refresh();
  }, [refresh]);

  return { data, state, refresh };
}
