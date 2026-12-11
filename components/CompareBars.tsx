"use client";
// 두 설계(또는 여러 모둠)의 차량 시험 결과 비교: 어디까지 통과했는지 + 승용차가 지날 때 처짐
import { VEHICLES, crossingDeflectionIndex, type CrossingResult } from "@/lib/vehicles";
import { VehicleLadder } from "./CrossingTest";

export default function CompareBars({
  items,
  showNumbers,
}: {
  items: { label: string; result: CrossingResult; tone: "a" | "b" }[];
  showNumbers: boolean;
}) {
  const vals = items.map((i) => (i.result.stable ? i.result.refDeflection : null));
  const max = Math.max(...vals.map((v) => v ?? 0), 1e-12);
  return (
    <div className="space-y-4" aria-label="결과 비교">
      <div>
        <p className="text-sm font-semibold mb-2">어떤 차까지 건넜나요?</p>
        {items.map((it) => (
          <div key={it.label} className="flex items-center gap-3 mb-2">
            <span className="w-14 shrink-0 font-bold" style={{ color: `var(--tone-${it.tone})` }}>{it.label}</span>
            <VehicleLadder result={it.result} />
          </div>
        ))}
      </div>
      <div>
        <p className="text-sm font-semibold mb-2">
          {VEHICLES[1].name}가 지날 때 가장 많이 내려간 정도 (막대가 길수록 많이 처짐)
        </p>
        {items.map((it, k) => {
          const v = vals[k];
          return (
            <div key={it.label} className="flex items-center gap-3 mb-2">
              <span className="w-14 shrink-0 font-bold" style={{ color: `var(--tone-${it.tone})` }}>{it.label}</span>
              <div className="flex-1 h-6 rounded-sm bar-track relative overflow-hidden">
                {v == null ? (
                  <span className="absolute inset-0 flex items-center px-2 text-xs">흔들림 — 비교할 수 없어요</span>
                ) : (
                  <div className={`h-full bar-fill bar-${it.tone}`} style={{ width: `${Math.max(4, (v / max) * 100)}%` }} />
                )}
              </div>
              {showNumbers && v != null && (
                <span className="w-12 text-right text-sm tabular-nums" title="도안 가 = 100">{crossingDeflectionIndex(v)}</span>
              )}
            </div>
          );
        })}
        {showNumbers && <p className="text-xs opacity-70">숫자: 처짐 지수 (도안 가 = 100)</p>}
      </div>
    </div>
  );
}
