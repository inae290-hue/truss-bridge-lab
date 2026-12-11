"use client";
import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import type { Session } from "@supabase/supabase-js";
import { supabaseBrowser, type ClassRow } from "@/lib/supabase";
import RunView from "@/components/teacher/RunView";
import { useClassPoll } from "@/lib/session";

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


function Dashboard({ email }: { email: string }) {
  const sb = supabaseBrowser();
  const [classes, setClasses] = useState<ClassRow[]>([]);
  const [curId, setCurId] = useState<string | null>(null);
  const [title, setTitle] = useState("");
  const { cls, setCls } = useClassPoll(curId, 4000);

  const loadClasses = useCallback(async () => {
    const { data } = await sb.from("classes").select("*").order("created_at", { ascending: false }).returns<ClassRow[]>();
    setClasses(data ?? []);
    setCurId((c) => c ?? data?.[0]?.id ?? null);
  }, [sb]);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    loadClasses();
  }, [loadClasses]);

  async function create() {
    const { data, error } = await sb.rpc("create_class", { p_title: title });
    if (!error && data) {
      setTitle("");
      await loadClasses();
      setCurId((data as ClassRow).id);
    }
  }

  return (
    <main className="flex-1 w-full max-w-[1500px] mx-auto px-4 py-4">
      <header className="flex flex-wrap items-center gap-3 mb-4">
        <div className="mr-auto">
          <p className="kicker">BRIDGE LAB · 교량 탐구실 · 선생님 진행 화면</p>
          <h1 className="text-2xl font-black">{cls?.title ?? "수업 진행"}</h1>
        </div>
        {classes.length > 0 && (
          <select className="field w-auto" value={curId ?? ""} onChange={(e) => setCurId(e.target.value)} aria-label="학급 고르기">
            {classes.map((c) => (
              <option key={c.id} value={c.id}>{c.code} · {c.title}</option>
            ))}
          </select>
        )}
        <details className="relative">
          <summary className="btn btn-sm cursor-pointer">+ 새 학급</summary>
          <div className="absolute right-0 mt-2 panel p-3 flex gap-2 z-10 w-72">
            <input className="field" placeholder="예: 2학년 3반" value={title} onChange={(e) => setTitle(e.target.value)} />
            <button className="btn btn-sm" onClick={create}>만들기</button>
          </div>
        </details>
        <span className="text-sm opacity-70">{email}</span>
        <button className="btn btn-sm" onClick={() => sb.auth.signOut()}>로그아웃</button>
      </header>
      {!classes.length && (
        <section className="panel p-6 max-w-lg space-y-3">
          <h2 className="text-xl font-extrabold">첫 학급을 만들어 주세요</h2>
          <div className="flex gap-2">
            <input className="field" placeholder="예: 2학년 3반" value={title} onChange={(e) => setTitle(e.target.value)} />
            <button className="btn btn-go" onClick={create}>만들기</button>
          </div>
        </section>
      )}
      {cls && <RunView key={cls.id} cls={cls} setCls={setCls} />}
    </main>
  );
}
