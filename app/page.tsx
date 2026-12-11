"use client";
import { useState } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { supabaseBrowser } from "@/lib/supabase";
import CrossingTest from "@/components/CrossingTest";
import { TEMPLATES } from "@/lib/bridge";

const GROUPS = Array.from({ length: 8 }, (_, i) => `${i + 1}모둠`);

export default function Home() {
  const router = useRouter();
  const [code, setCode] = useState("");
  const [label, setLabel] = useState(GROUPS[0]);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");

  async function join(e: React.FormEvent) {
    e.preventDefault();
    setErr("");
    setBusy(true);
    try {
      const sb = supabaseBrowser();
      const { data: s } = await sb.auth.getSession();
      if (!s.session || !s.session.user.is_anonymous) {
        if (s.session) await sb.auth.signOut();
        const { error } = await sb.auth.signInAnonymously();
        if (error) throw new Error("모둠 접속을 시작하지 못했어요. 선생님께 알려 주세요. (" + error.message + ")");
      }
      const { data, error } = await sb.rpc("join_class", { p_code: code.trim(), p_label: label });
      if (error) throw new Error(error.message.includes("학급 코드") ? "학급 코드를 찾을 수 없어요." : error.message);
      localStorage.setItem("tbl.group", String(data));
      router.push("/lab");
    } catch (e) {
      setErr(e instanceof Error ? e.message : "문제가 생겼어요.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <main className="flex-1 w-full max-w-5xl mx-auto px-5 py-10">
      <header className="mb-8">
        <p className="text-sm font-bold tracking-wide text-[var(--ink-soft)]">중학교 기술 · 건설기술 · 3차시</p>
        <h1 className="text-3xl md:text-4xl font-black mt-1">구조대 브릿지랩</h1>
        <p className="mt-2 text-lg">같은 재료로 더 무거운 차까지 건너는 다리를 만들려면, 막대를 어디에 놓을까?</p>
      </header>

      <div className="grid md:grid-cols-[1.2fr_1fr] gap-6 items-start">
        <section className="sheet p-4">
          <CrossingTest bars={TEMPLATES.pratt.design.bars} label="예: 스파게티 트러스 교량" />
          <p className="text-sm text-[var(--ink-soft)] mt-2">
            노란 점선이 원래 다리, 빨간 선이 차가 지날 때 처진 모양이에요(크게 과장해서 그렸어요). 경차부터 덤프트럭까지
            점점 무거운 차가 건너요. 우리 다리는 어디까지 버틸까요?
          </p>
        </section>

        <section className="sheet p-5">
          <h2 className="text-xl font-extrabold mb-3">모둠으로 들어가기</h2>
          <form onSubmit={join} className="space-y-3">
            <label className="block">
              <span className="text-sm font-bold">학급 코드 (선생님께 받은 6자리)</span>
              <input
                className="field mt-1 uppercase tracking-[0.3em] text-lg font-bold"
                value={code}
                onChange={(e) => setCode(e.target.value.toUpperCase())}
                maxLength={6}
                placeholder="ABC234"
                required
                autoComplete="off"
              />
            </label>
            <label className="block">
              <span className="text-sm font-bold">우리 모둠</span>
              <select className="field mt-1" value={label} onChange={(e) => setLabel(e.target.value)}>
                {GROUPS.map((g) => (
                  <option key={g}>{g}</option>
                ))}
              </select>
            </label>
            <p className="text-xs text-[var(--ink-soft)]">이름이나 학번은 쓰지 않아요. 모둠 이름으로만 기록돼요.</p>
            {err && <p className="note note-warn">{err}</p>}
            <button className="btn btn-primary w-full" disabled={busy || code.trim().length < 6}>
              {busy ? "들어가는 중…" : "실험실 들어가기"}
            </button>
          </form>
          <hr className="my-5 border-[var(--line)]" />
          <Link href="/teacher" className="btn w-full">선생님 화면</Link>
        </section>
      </div>
    </main>
  );
}
