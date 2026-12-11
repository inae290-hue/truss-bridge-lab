"use client";
import { deflectionIndex, type LoadCase } from "@/lib/bridge";
import type { SolveResult } from "@/lib/solver/types";

export default function CompareBars({
  items,
  loadCase,
  showNumbers,
}: {
  items: { label: string; result: SolveResult | null; tone: "a" | "b" }[];
  loadCase: LoadCase;
  showNumbers: boolean;
}) {
  const vals = items.map((i) => (i.result && i.result.stable ? i.result.maxDeflection.value : null));
  const max = Math.max(...vals.map((v) => v ?? 0), 1e-12);
  return (
    <div className="compare-bars" aria-label="처짐 비교 막대">
      <p className="text-sm font-semibold mb-2">가장 많이 내려간 정도 (막대가 길수록 많이 처짐)</p>
      {items.map((it, k) => {
        const v = vals[k];
        return (
          <div key={it.label} className="flex items-center gap-3 mb-2">
            <span className="w-14 shrink-0 font-bold" style={{ color: `var(--tone-${it.tone})` }}>
              {it.label}
            </span>
            <div className="flex-1 h-6 rounded-sm bar-track relative overflow-hidden">
              {v === null ? (
                <span className="absolute inset-0 flex items-center px-2 text-xs">흔들림 — 비교할 수 없어요</span>
              ) : (
                <div
                  className={`h-full bar-fill bar-${it.tone}`}
                  style={{ width: `${Math.max(4, (v / max) * 100)}%` }}
                />
              )}
            </div>
            {showNumbers && v !== null && (
              <span className="w-16 text-right text-sm tabular-nums" title="도안 가 = 100">
                {deflectionIndex(v, loadCase)}
              </span>
            )}
          </div>
        );
      })}
      {showNumbers && <p className="text-xs opacity-70">숫자: 처짐 지수 (도안 가 = 100)</p>}
    </div>
  );
}
