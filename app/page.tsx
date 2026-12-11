"use client";
import { useState } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { supabaseBrowser } from "@/lib/supabase";
import BridgeRun from "@/components/BridgeRun";
import { TEMPLATES } from "@/lib/bridge";
import { VEHICLES } from "@/lib/vehicles";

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
        if (error) throw new Error("모둠 접속을 시작하지 못했어요. 선생님께 알려 주세요.");
      }
      const { data, error } = await sb.rpc("join_class", { p_code: code.trim(), p_label: label });
      if (error) throw new Error(error.message.includes("학급 코드") ? "학급 코드를 찾을 수 없어요." : error.message);
      localStorage.setItem("tbl.group", String(data));
      router.push("/play");
    } catch (e) {
      setErr(e instanceof Error ? e.message : "문제가 생겼어요.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <main className="flex-1 w-full max-w-6xl mx-auto px-5 py-8">
      <header className="mb-6">
        <p className="kicker">중학교 기술 · 건설 기술 · 1~2차시</p>
        <h1 className="text-4xl md:text-5xl font-black mt-1">
          BRIDGE LAB <span className="text-[var(--ink-soft)]">교량 탐구실</span>
        </h1>
        <p className="mt-3 text-xl">
          모둠이 함께 <b>다리를 설계</b>하고, 모든 모둠의 다리에 <b>차를 동시에</b> 보내 봐요.
          <br />
          가장 무거운 차까지 버티는 다리는 어느 모둠일까요?
        </p>
      </header>

      <div className="grid lg:grid-cols-[1.4fr_1fr] gap-6 items-start">
        <section className="panel p-4">
          <BridgeRun
            entries={[{ id: "demo", bars: TEMPLATES.pratt.design.bars }]}
            vehicles={VEHICLES}
            labels={{ demo: "예시 다리 — 어디까지 버틸까요?" }}
            startLabel="▶ 예시 다리에 차 보내기"
          />
        </section>

        <section className="panel p-5 space-y-4">
          <h2 className="text-2xl font-extrabold">모둠으로 참여</h2>
          <form onSubmit={join} className="space-y-3">
            <label className="block">
              <span className="font-bold">학급 코드 (6자리)</span>
              <input
                className="field mt-1 uppercase tracking-[0.35em] text-2xl font-black text-center"
                value={code}
                onChange={(e) => setCode(e.target.value.toUpperCase())}
                maxLength={6}
                placeholder="ABC234"
                required
                autoComplete="off"
              />
            </label>
            <label className="block">
              <span className="font-bold">우리 모둠</span>
              <select className="field mt-1 text-lg" value={label} onChange={(e) => setLabel(e.target.value)}>
                {GROUPS.map((g) => (
                  <option key={g}>{g}</option>
                ))}
              </select>
            </label>
            {err && <p className="note note-warn">{err}</p>}
            <button className="btn btn-go w-full text-lg" disabled={busy || code.trim().length < 6}>
              {busy ? "들어가는 중…" : "참여하기"}
            </button>
            <p className="text-xs text-[var(--ink-soft)]">이름이나 학번은 쓰지 않아요. 모둠 이름으로만 기록돼요.</p>
          </form>
          <hr className="border-[var(--line)]" />
          <Link href="/teacher" className="btn w-full">🧑‍🏫 선생님 진행 화면</Link>
        </section>
      </div>
    </main>
  );
}
