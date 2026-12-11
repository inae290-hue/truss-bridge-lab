import { createClient, type SupabaseClient } from "@supabase/supabase-js";

const url = process.env.NEXT_PUBLIC_SUPABASE_URL!;
const key = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY!;

let browserClient: SupabaseClient | null = null;

/** 브라우저용 (세션은 localStorage에 저장) */
export function supabaseBrowser(): SupabaseClient {
  if (!browserClient) browserClient = createClient(url, key);
  return browserClient;
}

/** 서버용: 요청한 사용자의 토큰으로 접속 → RLS가 그대로 적용된다 (service role 키 사용 안 함) */
export function supabaseAsUser(accessToken: string): SupabaseClient {
  return createClient(url, key, {
    global: { headers: { Authorization: `Bearer ${accessToken}` } },
    auth: { persistSession: false, autoRefreshToken: false },
  });
}

// ---------- 테이블 자료형 ----------
export interface ClassRow {
  id: string;
  teacher_id: string;
  code: string;
  title: string;
  ai_enabled: boolean;
  show_numbers: boolean;
  load_case: "vehicle" | "center" | "spread";
  show_leaderboard: boolean;
  max_members: number;
  stage: "lobby" | "design" | "present" | "test" | "result";
  design_minutes: number;
  design_ends_at: string | null;
  material_budget: number;
  present_index: number;
  ai_rules: string;
  created_at: string;
}

export interface GroupRow {
  id: string;
  class_id: string;
  label: string;
  auth_uid: string | null;
  created_at: string;
}

export interface DesignRow {
  id: string;
  group_id: string;
  version: number;
  parent_id: string | null;
  name: string;
  bars: [number, number, number, number][];
  conditions: { loadCase: "vehicle" | "center" | "spread"; maxMembers: number };
  result: unknown;
  stable: boolean | null;
  change_count: number | null;
  created_at: string;
}

export type EntryKind =
  | "vote"
  | "prediction"
  | "interpretation"
  | "revision_plan"
  | "final_reason"
  | "reflection";

export interface EntryRow {
  id: string;
  group_id: string;
  design_id: string | null;
  kind: EntryKind;
  text: string;
  meta: Record<string, unknown>;
  created_at: string;
}

export interface AiTurnRow {
  id: string;
  group_id: string;
  design_id: string | null;
  compare_design_id: string | null;
  question_type: string;
  question: string;
  source: "ai" | "card";
  decision: "accept" | "hold" | "reject" | null;
  checked_location: string | null;
  reason: string | null;
  changed_thinking: string | null;
  created_at: string;
  decided_at: string | null;
}
