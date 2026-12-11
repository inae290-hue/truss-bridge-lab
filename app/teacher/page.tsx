"use client";
import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import type { Session } from "@supabase/supabase-js";
import {
  supabaseBrowser,
  type AiTurnRow,
  type ClassRow,
  type DesignRow,
  type EntryRow,
  type GroupRow,
} from "@/lib/supabase";
import ThinkingTimeline from "@/components/ThinkingTimeline";
import Leaderboard from "@/components/Leaderboard";
import { LOAD_CASE_LABEL } from "@/lib/bridge";

export default function TeacherPage() {
  const sb = supabaseBrowser();
  const [session, setSession] = useState<Session | null | undefined>(undefined);

  useEffect(() => {
    sb.auth.getSession().then(({ data }) => setSession(data.session));
    const { data: sub } = sb.auth.onAuthStateChange((_e, s) => setSession(s));
    return () => sub.subscription.unsubscribe();
  }, [sb]);

  if (session === undefined) return <main className="p-10 text-center">불러오는 중…</main>;
  if (!session || session.user.is_anonymous) return <Login hadStudentSession={!!session} />;
  return <Dashboard email={session.user.email ?? ""} />;
}

function Login({ hadStudentSession }: { hadStudentSession: boolean }) {
  const sb = supabaseBrowser();
  const [email, setEmail] = useState("");
  const [pw, setPw] = useState("");
  const [mode, setMode] = useState<"in" | "up">("in");
  const [msg, setMsg] = useState("");
  const [busy, setBusy] = useState(false);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setMsg("");
    if (hadStudentSession) await sb.auth.signOut();
    if (mode === "in") {
      const { error } = await sb.auth.signInWithPassword({ email, password: pw });
      if (error) setMsg(error.message.includes("confirm") ? "이메일 인증을 먼저 완료해 주세요." : "이메일 또는 비밀번호를 확인해 주세요.");
    } else {
      const { data, error } = await sb.auth.signUp({
        email,
        password: pw,
        options: { emailRedirectTo: `${window.location.origin}/teacher` },
      });
      if (error) setMsg(error.message);
      else if (!data.session) setMsg("인증 메일을 보냈어요. 메일의 링크를 누른 뒤 로그인해 주세요.");
    }
    setBusy(false);
  }

  return (
    <main className="flex-1 w-full max-w-md mx-auto px-5 py-12">
      <Link href="/" className="text-sm underline">← 처음 화면</Link>
      <h1 className="text-2xl font-black mt-3 mb-4">선생님 {mode === "in" ? "로그인" : "가입"}</h1>
      <form onSubmit={submit} className="sheet p-5 space-y-3">
        <input className="field" type="email" placeholder="이메일" value={email} onChange={(e) => setEmail(e.target.value)} required />
        <input className="field" type="password" placeholder="비밀번호 (6자 이상)" minLength={6} value={pw} onChange={(e) => setPw(e.target.value)} required />
        {msg && <p className="note">{msg}</p>}
        <button className="btn btn-primary w-full" disabled={busy}>{mode === "in" ? "로그인" : "가입하기"}</button>
        <button type="button" className="text-sm underline" onClick={() => setMode(mode === "in" ? "up" : "in")}>
          {mode === "in" ? "처음이신가요? 가입하기" : "이미 계정이 있어요"}
        </button>
      </form>
    </main>
  );
}

interface GroupSummary {
  g: GroupRow;
  designs: DesignRow[];
  entries: EntryRow[];
  turns: AiTurnRow[];
}

function Dashboard({ email }: { email: string }) {
  const sb = supabaseBrowser();
  const [classes, setClasses] = useState<ClassRow[]>([]);
  const [cur, setCur] = useState<ClassRow | null>(null);
  const [groups, setGroups] = useState<GroupSummary[]>([]);
  const [open, setOpen] = useState<string | null>(null);
  const [title, setTitle] = useState("");
  const [saved, setSaved] = useState("");

  const loadClasses = useCallback(async () => {
    const { data } = await sb.from("classes").select("*").order("created_at", { ascending: false }).returns<ClassRow[]>();
    setClasses(data ?? []);
    setCur((c) => (c ? (data ?? []).find((x) => x.id === c.id) ?? null : (data ?? [])[0] ?? null));
  }, [sb]);

  const loadGroups = useCallback(async (cls: ClassRow) => {
    const { data: gs } = await sb.from("groups").select("*").eq("class_id", cls.id).order("label").returns<GroupRow[]>();
    const ids = (gs ?? []).map((g) => g.id);
    if (!ids.length) return setGroups([]);
    const [d, e, t] = await Promise.all([
      sb.from("designs").select("*").in("group_id", ids).order("version").returns<DesignRow[]>(),
      sb.from("entries").select("*").in("group_id", ids).order("created_at").returns<EntryRow[]>(),
      sb.from("ai_turns").select("*").in("group_id", ids).order("created_at").returns<AiTurnRow[]>(),
    ]);
    setGroups(
      (gs ?? []).map((g) => ({
        g,
        designs: (d.data ?? []).filter((x) => x.group_id === g.id),
        entries: (e.data ?? []).filter((x) => x.group_id === g.id),
        turns: (t.data ?? []).filter((x) => x.group_id === g.id),
      })),
    );
  }, [sb]);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    loadClasses();
  }, [loadClasses]);
  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    if (cur) loadGroups(cur);
  }, [cur, loadGroups]);

  async function create() {
    const { data, error } = await sb.rpc("create_class", { p_title: title });
    if (!error && data) {
      setTitle("");
      await loadClasses();
      setCur(data as ClassRow);
    }
  }

  async function update(patch: Partial<ClassRow>) {
    if (!cur) return;
    const { data } = await sb.from("classes").update(patch).eq("id", cur.id).select("*").single<ClassRow>();
    if (data) {
      setCur(data);
      setSaved("저장됨");
      setTimeout(() => setSaved(""), 1500);
    }
  }

  return (
    <main className="flex-1 w-full max-w-6xl mx-auto px-4 py-6">
      <header className="flex flex-wrap justify-between items-center gap-3 mb-5">
        <div>
          <p className="text-xs font-bold text-[var(--ink-soft)]">구조대 브릿지랩 · 선생님</p>
          <h1 className="text-2xl font-black">수업 관리</h1>
        </div>
        <div className="flex items-center gap-3 text-sm">
          <span>{email}</span>
          <button className="btn btn-sm" onClick={() => sb.auth.signOut()}>로그아웃</button>
        </div>
      </header>

      <div className="grid lg:grid-cols-[300px_1fr] gap-5 items-start">
        <aside className="space-y-4">
          <div className="sheet p-3 space-y-2">
            <h2 className="font-extrabold">학급</h2>
            {classes.map((c) => (
              <button
                key={c.id}
                className={`w-full text-left p-2 rounded border-2 ${cur?.id === c.id ? "border-[var(--ink)] bg-[#fff6d6]" : "border-transparent"}`}
                onClick={() => { setCur(c); setOpen(null); }}
              >
                <b className="tracking-widest">{c.code}</b> · {c.title}
              </button>
            ))}
            <div className="flex gap-2 pt-2">
              <input className="field" placeholder="예: 2학년 3반" value={title} onChange={(e) => setTitle(e.target.value)} />
              <button className="btn btn-sm" onClick={create}>만들기</button>
            </div>
          </div>

          {cur && (
            <div className="sheet p-3 space-y-3 text-sm">
              <div className="text-center">
                <p className="font-bold">학급 코드</p>
                <p className="text-4xl font-black tracking-[0.25em]">{cur.code}</p>
              </div>
              <label className="flex items-center justify-between gap-2">
                <span className="font-bold">AI 질문 사용</span>
                <input type="checkbox" checked={cur.ai_enabled} onChange={(e) => update({ ai_enabled: e.target.checked })} />
              </label>
              <p className="text-xs opacity-70 -mt-2">끄면 같은 기준의 질문 카드로 대신해요.</p>
              <label className="flex items-center justify-between gap-2">
                <span className="font-bold">처짐 수치 보이기</span>
                <input type="checkbox" checked={cur.show_numbers} onChange={(e) => update({ show_numbers: e.target.checked })} />
              </label>
              <label className="flex items-center justify-between gap-2">
                <span className="font-bold">학생에게 모둠 비교 공개</span>
                <input type="checkbox" checked={cur.show_leaderboard} onChange={(e) => update({ show_leaderboard: e.target.checked })} />
              </label>
              <p className="text-xs opacity-70 -mt-2">설계하는 동안 따라 하지 않도록, 발표·정리 때 켜는 것을 추천해요.</p>
              <p className="text-xs"><b>시험:</b> {LOAD_CASE_LABEL[cur.load_case]}</p>
              <label className="block">
                <span className="font-bold">막대 최대 개수</span>
                <input className="field mt-1" type="number" min={3} max={60} value={cur.max_members}
                  onChange={(e) => update({ max_members: Number(e.target.value) })} />
              </label>
              <label className="block">
                <span className="font-bold">AI 질문 기준</span>
                <textarea className="field mt-1 text-xs" rows={6} defaultValue={cur.ai_rules} key={cur.id}
                  onBlur={(e) => e.target.value !== cur.ai_rules && update({ ai_rules: e.target.value })} />
              </label>
              {saved && <p className="note note-ok">{saved}</p>}
            </div>
          )}
        </aside>

        <section className="space-y-3">
          {!cur && <p className="sheet p-5">왼쪽에서 학급을 만들어 주세요.</p>}
          {cur && (
            <div className="flex justify-between items-center">
              <h2 className="text-lg font-extrabold">모둠 현황 ({groups.length})</h2>
              <button className="btn btn-sm" onClick={() => loadGroups(cur)}>새로고침</button>
            </div>
          )}
          {cur && groups.length > 0 && (
            <details className="sheet p-3" open>
              <summary className="font-extrabold cursor-pointer">모둠 비교 (순위)</summary>
              <div className="mt-3">
                <Leaderboard key={`${cur.id}-${groups.length}`} classId={cur.id} showNumbers={cur.show_numbers} />
              </div>
            </details>
          )}
          {cur && groups.length === 0 && <p className="sheet p-4 text-sm">아직 들어온 모둠이 없어요. 학생들에게 학급 코드를 알려 주세요.</p>}
          {groups.map((s) => {
            const flags = helpFlags(s);
            const isOpen = open === s.g.id;
            const last = [...s.designs, ...s.entries, ...s.turns].map((x) => x.created_at).sort().at(-1);
            return (
              <div key={s.g.id} className="sheet p-3">
                <button className="w-full flex flex-wrap items-center justify-between gap-2 text-left" onClick={() => setOpen(isOpen ? null : s.g.id)}>
                  <span className="font-extrabold text-lg">{s.g.label}</span>
                  <span className="text-sm flex flex-wrap gap-3">
                    <span>단계: <b>{stageOf(s)}</b></span>
                    <span>실험 {s.designs.length}</span>
                    <span>질문 {s.turns.length}</span>
                    {last && <span className="opacity-70">{new Date(last).toLocaleTimeString("ko-KR", { hour: "2-digit", minute: "2-digit" })}</span>}
                  </span>
                </button>
                {flags.length > 0 && (
                  <div className="flex flex-wrap gap-1 mt-2">
                    {flags.map((f) => <span key={f} className="chip chip-reject">도움 필요 · {f}</span>)}
                  </div>
                )}
                {isOpen && (
                  <div className="mt-4 border-t border-dashed border-[var(--line)] pt-4">
                    <ThinkingTimeline designs={s.designs} entries={s.entries} turns={s.turns} />
                  </div>
                )}
              </div>
            );
          })}
        </section>
      </div>
    </main>
  );
}

function stageOf(s: GroupSummary): string {
  const kinds = new Set(s.entries.map((e) => e.kind));
  if (kinds.has("reflection") || kinds.has("final_reason")) return "정리";
  if (s.turns.length) return "AI 검토·수정";
  if (kinds.has("interpretation")) return "결과 비교";
  if (s.designs.length) return "설계·실험";
  if (kinds.has("vote")) return "도입";
  return "시작 전";
}

function helpFlags(s: GroupSummary): string[] {
  const f: string[] = [];
  const unstable = s.designs.filter((d) => d.stable === false).length;
  if (unstable >= 3) f.push(`흔들리는 설계 ${unstable}번`);
  const multi = s.designs.filter((d) => (d.change_count ?? 0) > 1).length;
  if (multi >= 2) f.push("한 번에 여러 곳 수정");
  const shortReason = s.turns.filter((t) => t.decision && (t.reason ?? "").trim().length < 8).length;
  if (shortReason >= 2) f.push("판단 이유가 짧음");
  const pending = s.turns.filter((t) => !t.decision).length;
  if (pending >= 1 && s.turns.length >= 2) f.push("질문에 답하지 않음");
  if (s.designs.length >= 4 && !s.entries.some((e) => e.kind === "interpretation")) f.push("해석 없이 반복 실험");
  return f;
}
