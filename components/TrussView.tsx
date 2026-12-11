"use client";
// 격자 위 트러스를 그린다. 편집 모드, 처진 모양(같은 배율), 지나가는 차, 처짐 한계선, 부러진 막대를 표시한다.
import { useState } from "react";
import { GRID, barKey, normalizeBar, pointKey, type Bar } from "@/lib/bridge";
import { DEFLECTION_LIMIT, crossingScale, type Vehicle } from "@/lib/vehicles";
import VehicleShape from "./VehicleShape";

const U = 80; // 격자 한 칸(px)
const OX = 76;
const OY = 214;
const W = OX * 2 + U * GRID.width;
const H = OY + 104;
const MAX_DRAW = 1.6; // 그림에서 최대 이동량(칸)

const px = (x: number) => OX + U * x;
const py = (y: number) => OY - U * y;

/** 절점 이름 → 이동량(격자 단위, 실제 값) */
export type DispMap = Map<string, { ux: number; uy: number }>;

export interface TrussViewProps {
  bars: Bar[];
  disp?: DispMap | null; // 있으면 처진 모양을 겹쳐 그림
  vehicle?: { v: Vehicle; frontX: number } | null;
  brokenMember?: number | null; // bars 배열의 순번
  sagFail?: boolean;
  showLimit?: boolean;
  unstableText?: string | null;
  editable?: boolean;
  onToggleBar?: (bar: Bar) => void;
  markable?: boolean;
  mark?: string | null;
  onMark?: (point: string) => void;
  highlightAdded?: Bar[];
  highlightRemoved?: Bar[];
  label?: string;
  tone?: "a" | "b" | "plain";
  caption?: React.ReactNode;
}

export default function TrussView({
  bars,
  disp,
  vehicle,
  brokenMember = null,
  sagFail,
  showLimit,
  unstableText,
  editable,
  onToggleBar,
  markable,
  mark,
  onMark,
  highlightAdded = [],
  highlightRemoved = [],
  label,
  tone = "plain",
  caption,
}: TrussViewProps) {
  const [sel, setSel] = useState<[number, number] | null>(null);
  const scale = crossingScale();

  // 그림용 이동량 (배율 적용, 너무 크면 줄임)
  const draw = new Map<string, { dx: number; dy: number }>();
  let clipped = false;
  if (disp) {
    for (const [k, d] of disp) {
      let dx = d.ux * scale;
      let dy = d.uy * scale;
      const mag = Math.hypot(dx, dy);
      if (mag > MAX_DRAW) {
        dx *= MAX_DRAW / mag;
        dy *= MAX_DRAW / mag;
        clipped = true;
      }
      draw.set(k, { dx, dy });
    }
  }
  const shown = !!disp;
  const at = (x: number, y: number) => {
    const d = draw.get(pointKey(x, y)) ?? { dx: 0, dy: 0 };
    return [px(x + d.dx), py(y + d.dy)] as const;
  };
  /** 상판 위 임의 x의 (처진) 높이 */
  const deckY = (x: number) => {
    if (x <= 0 || x >= GRID.width) return py(0);
    const i = Math.floor(x);
    const t = x - i;
    const a = draw.get(pointKey(i, 0))?.dy ?? 0;
    const b = draw.get(pointKey(i + 1, 0))?.dy ?? 0;
    return py(a * (1 - t) + b * t);
  };

  const barSet = new Set(bars.map(barKey));
  const addedSet = new Set(highlightAdded.map(barKey));
  const limitY = py(-DEFLECTION_LIMIT * scale);

  function clickPoint(x: number, y: number) {
    if (markable && onMark) {
      onMark(pointKey(x, y));
      return;
    }
    if (!editable || !onToggleBar) return;
    if (!sel) return setSel([x, y]);
    const [sx, sy] = sel;
    if (sx === x && sy === y) return setSel(null);
    if (Math.abs(sx - x) <= 1 && Math.abs(sy - y) <= 1) {
      onToggleBar(normalizeBar([sx, sy, x, y]));
    }
    setSel([x, y]);
  }

  const accent = tone === "a" ? "var(--tone-a)" : tone === "b" ? "var(--tone-b)" : "var(--ink)";

  return (
    <figure className="truss-figure">
      {label && (
        <figcaption className="truss-label" style={{ color: accent }}>
          {label}
        </figcaption>
      )}
      <svg viewBox={`0 0 ${W} ${H}`} className="w-full h-auto select-none touch-manipulation" role="img" aria-label={label ?? "트러스 교량"}>
        {/* 강과 양쪽 도로 */}
        <path
          d={`M ${px(0) + 10} ${OY + 86} Q ${px(GRID.width / 2)} ${OY + 100} ${px(GRID.width) - 10} ${OY + 86}`}
          fill="none" stroke="var(--water)" strokeWidth={3} strokeDasharray="10 8" opacity={0.55}
        />
        <g fill="var(--road)">
          <rect x={0} y={py(0) + 22} width={px(0) - 6} height={OY + 104 - (py(0) + 22)} />
          <rect x={px(GRID.width) + 6} y={py(0) + 22} width={W - px(GRID.width) - 6} height={OY + 104 - (py(0) + 22)} />
        </g>
        <g stroke="var(--ink)" strokeWidth={2}>
          <line x1={0} y1={py(0)} x2={px(0)} y2={py(0)} strokeWidth={3} />
          <line x1={px(GRID.width)} y1={py(0)} x2={W} y2={py(0)} strokeWidth={3} />
        </g>
        {/* 지지대: 왼쪽 핀, 오른쪽 롤러 */}
        <g stroke="var(--ink)" strokeWidth={2} fill="var(--paper-2)">
          <path d={`M ${px(0)} ${py(0)} l -13 22 h 26 z`} />
          <path d={`M ${px(GRID.width)} ${py(0)} l -13 18 h 26 z`} />
          <circle cx={px(GRID.width) - 7} cy={py(0) + 22} r={3.5} />
          <circle cx={px(GRID.width) + 7} cy={py(0) + 22} r={3.5} />
        </g>

        {/* 처짐 한계선 */}
        {showLimit && (
          <g>
            <line
              x1={px(0.4)} y1={limitY} x2={px(GRID.width - 0.4)} y2={limitY}
              stroke={sagFail ? "var(--deflect)" : "var(--ink-soft)"} strokeWidth={sagFail ? 2.5 : 1.5} strokeDasharray="3 5"
            />
            <text x={px(GRID.width - 0.4)} y={limitY + 14} fontSize={11} textAnchor="end" fill={sagFail ? "var(--deflect)" : "var(--ink-soft)"}>
              처짐 한계선
            </text>
          </g>
        )}

        {/* 격자점 */}
        {Array.from({ length: GRID.width + 1 }).flatMap((_, x) =>
          Array.from({ length: GRID.height + 1 }).map((__, y) => (
            <circle key={`g${x}${y}`} cx={px(x)} cy={py(y)} r={2.5} fill="var(--grid)" />
          )),
        )}

        {/* 지워진 막대(수정 전) */}
        {highlightRemoved.map((b) => {
          const [x1, y1, x2, y2] = b;
          return (
            <line key={`rm-${barKey(b)}`} x1={px(x1)} y1={py(y1)} x2={px(x2)} y2={py(y2)}
              stroke="var(--removed)" strokeWidth={5} strokeDasharray="4 6" strokeLinecap="round" />
          );
        })}

        {/* 원래 모양 (처진 모양이 있으면 흐린 점선) */}
        {bars.map((b) => {
          const [x1, y1, x2, y2] = normalizeBar(b);
          const isNew = addedSet.has(barKey(b));
          return (
            <line key={`b-${barKey(b)}`} x1={px(x1)} y1={py(y1)} x2={px(x2)} y2={py(y2)}
              stroke={isNew ? "var(--added)" : "var(--pasta)"}
              strokeWidth={shown ? 3 : 6} strokeLinecap="round"
              strokeDasharray={shown ? "5 5" : undefined} opacity={shown ? 0.45 : 1} />
          );
        })}

        {/* 처진 모양 */}
        {shown &&
          bars.map((b, i) => {
            const [x1, y1, x2, y2] = normalizeBar(b);
            const [ax, ay] = at(x1, y1);
            const [bx, by] = at(x2, y2);
            const broken = brokenMember === i;
            if (broken) {
              const mx = (ax + bx) / 2;
              const my = (ay + by) / 2;
              return (
                <g key={`d-${barKey(b)}`}>
                  <line x1={ax} y1={ay} x2={mx - (bx - ax) * 0.08} y2={my - (by - ay) * 0.08} stroke="var(--deflect)" strokeWidth={5} strokeLinecap="round" />
                  <line x1={mx + (bx - ax) * 0.08} y1={my + (by - ay) * 0.08} x2={bx} y2={by} stroke="var(--deflect)" strokeWidth={5} strokeLinecap="round" />
                  <g transform={`translate(${mx} ${my})`} stroke="var(--ink)" strokeWidth={3} strokeLinecap="round">
                    <line x1={-8} y1={-8} x2={8} y2={8} />
                    <line x1={8} y1={-8} x2={-8} y2={8} />
                  </g>
                  <circle cx={mx} cy={my} r={16} fill="none" stroke="var(--deflect)" strokeWidth={2} strokeDasharray="3 3" />
                </g>
              );
            }
            return (
              <line key={`d-${barKey(b)}`} x1={ax} y1={ay} x2={bx} y2={by}
                stroke="var(--deflect)" strokeWidth={4} strokeLinecap="round" />
            );
          })}

        {/* 지나가는 차 */}
        {vehicle && <VehicleShape v={vehicle.v} frontX={vehicle.frontX} px={px} deckY={deckY} unit={U} />}

        {/* 학생이 표시한 곳 */}
        {mark && (() => {
          const [x, y] = mark.split(",").map(Number);
          return (
            <g transform={`translate(${px(x)} ${py(y) + 10})`}>
              <line x1={0} y1={0} x2={0} y2={34} stroke="var(--ink)" strokeWidth={2} />
              <path d="M 0 0 l 18 6 l -18 6 z" fill="var(--flag)" stroke="var(--ink)" strokeWidth={1.5} />
              <text x={4} y={48} fontSize={12} fill="var(--ink)" textAnchor="middle">우리 표시</text>
            </g>
          );
        })()}

        {/* 클릭 영역 */}
        {(editable || markable) &&
          Array.from({ length: GRID.width + 1 }).flatMap((_, x) =>
            Array.from({ length: GRID.height + 1 }).map((__, y) => {
              const isSel = sel && sel[0] === x && sel[1] === y;
              const near = !markable && sel && !isSel && Math.abs(sel[0] - x) <= 1 && Math.abs(sel[1] - y) <= 1;
              const willRemove = near && barSet.has(barKey([sel![0], sel![1], x, y]));
              return (
                <g key={`h${x}${y}`} onClick={() => clickPoint(x, y)} className="cursor-pointer">
                  <circle cx={px(x)} cy={py(y)} r={20} fill="transparent" />
                  {isSel && !markable && <circle cx={px(x)} cy={py(y)} r={11} fill="none" stroke="var(--ink)" strokeWidth={3} />}
                  {near && (
                    <circle cx={px(x)} cy={py(y)} r={7} fill={willRemove ? "var(--removed)" : "var(--added)"} opacity={0.5} />
                  )}
                </g>
              );
            }),
          )}
      </svg>
      {unstableText && (
        <p className="note note-warn">
          구조가 흔들려서 차가 건널 수 없어요. 삼각형이 되도록 막대를 확인해 볼까요?
          <span className="block text-xs opacity-70 mt-1">({unstableText})</span>
        </p>
      )}
      {clipped && <p className="note">너무 많이 처져서 그림을 일부 줄여서 그렸어요.</p>}
      {caption}
    </figure>
  );
}
