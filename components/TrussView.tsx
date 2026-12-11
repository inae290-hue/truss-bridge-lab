"use client";
// 격자 위 트러스를 그리고(편집 가능), 해석 결과가 있으면 처진 모양을 같은 배율로 겹쳐 그린다.
import { useMemo, useState } from "react";
import {
  GRID,
  barKey,
  displayScale,
  normalizeBar,
  pointKey,
  type Bar,
  type LoadCase,
} from "@/lib/bridge";
import type { SolveResult } from "@/lib/solver/types";

const U = 80; // 격자 한 칸(px)
const OX = 44;
const OY = 214;
const W = OX * 2 + U * GRID.width;
const H = OY + 78;
const MAX_DRAW = 1.2; // 그림에서 최대 이동량(칸). 넘으면 잘라서 그림

const px = (x: number) => OX + U * x;
const py = (y: number) => OY - U * y;

export interface TrussViewProps {
  bars: Bar[];
  loadCase: LoadCase;
  result?: SolveResult | null;
  editable?: boolean;
  onToggleBar?: (bar: Bar) => void;
  markable?: boolean;
  mark?: string | null;
  onMark?: (point: string) => void;
  highlightAdded?: Bar[];
  highlightRemoved?: Bar[];
  label?: string;
  tone?: "a" | "b" | "plain";
}

export default function TrussView({
  bars,
  loadCase,
  result,
  editable,
  onToggleBar,
  markable,
  mark,
  onMark,
  highlightAdded = [],
  highlightRemoved = [],
  label,
  tone = "plain",
}: TrussViewProps) {
  const [sel, setSel] = useState<[number, number] | null>(null);
  const scale = displayScale(loadCase);

  const disp = useMemo(() => {
    const m = new Map<string, { dx: number; dy: number }>();
    if (result && result.stable) {
      let clipped = false;
      for (const d of result.displacements) {
        let dx = d.ux * scale;
        let dy = d.uy * scale;
        const mag = Math.hypot(dx, dy);
        if (mag > MAX_DRAW) {
          dx *= MAX_DRAW / mag;
          dy *= MAX_DRAW / mag;
          clipped = true;
        }
        m.set(d.node, { dx, dy });
      }
      return { m, clipped };
    }
    return { m, clipped: false };
  }, [result, scale]);

  const shown = !!(result && result.stable);
  const unstable = !!(result && !result.stable);
  const barSet = new Set(bars.map(barKey));
  const addedSet = new Set(highlightAdded.map(barKey));

  function clickPoint(x: number, y: number) {
    if (markable && onMark) {
      onMark(pointKey(x, y));
      return;
    }
    if (!editable || !onToggleBar) return;
    if (!sel) {
      setSel([x, y]);
      return;
    }
    const [sx, sy] = sel;
    if (sx === x && sy === y) {
      setSel(null);
      return;
    }
    if (Math.abs(sx - x) <= 1 && Math.abs(sy - y) <= 1) {
      onToggleBar(normalizeBar([sx, sy, x, y]));
      setSel([x, y]);
    } else {
      setSel([x, y]);
    }
  }

  const loadNodes =
    loadCase === "center"
      ? [[GRID.width / 2, 0, 1]]
      : Array.from({ length: GRID.width - 1 }, (_, i) => [i + 1, 0, 0.6]);

  const accent = tone === "a" ? "var(--tone-a)" : tone === "b" ? "var(--tone-b)" : "var(--ink)";

  return (
    <figure className="truss-figure">
      {label && (
        <figcaption className="truss-label" style={{ color: accent }}>
          {label}
        </figcaption>
      )}
      <svg
        viewBox={`0 0 ${W} ${H}`}
        className="w-full h-auto select-none touch-manipulation"
        role="img"
        aria-label={label ?? "트러스 교량 설계"}
      >
        {/* 강 */}
        <path
          d={`M ${px(0) + 14} ${OY + 50} Q ${px(GRID.width / 2)} ${OY + 72} ${px(GRID.width) - 14} ${OY + 50}`}
          fill="none"
          stroke="var(--water)"
          strokeWidth={3}
          strokeDasharray="10 8"
          opacity={0.6}
        />
        {/* 지지대: 왼쪽 핀, 오른쪽 롤러 */}
        <g stroke="var(--ink)" strokeWidth={2} fill="var(--paper-2)">
          <path d={`M ${px(0)} ${py(0)} l -14 24 h 28 z`} />
          <path d={`M ${px(0) - 20} ${py(0) + 24} h 40`} />
          <path d={`M ${px(GRID.width)} ${py(0)} l -14 20 h 28 z`} />
          <circle cx={px(GRID.width) - 8} cy={py(0) + 25} r={4} />
          <circle cx={px(GRID.width) + 8} cy={py(0) + 25} r={4} />
          <path d={`M ${px(GRID.width) - 20} ${py(0) + 30} h 40`} />
        </g>

        {/* 하중: 상판 점에 매단 추 (처진 모양을 따라 함께 내려감) */}
        <g>
          {loadNodes.map(([x, , w]) => {
            const d = disp.m.get(pointKey(x, 0)) ?? { dx: 0, dy: 0 };
            const cx = px(x + d.dx);
            const cy = py(d.dy);
            const s = w === 1 ? 1 : 0.62;
            return (
              <g key={`load-${x}`}>
                <line x1={cx} y1={cy} x2={cx} y2={cy + 18} stroke="var(--load)" strokeWidth={1.8} />
                <path
                  d={`M ${cx - 9 * s} ${cy + 18} h ${18 * s} l ${4 * s} ${20 * s} h ${-26 * s} z`}
                  fill="var(--load)"
                  stroke="var(--ink)"
                  strokeWidth={1.2}
                />
              </g>
            );
          })}
        </g>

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
            <line
              key={`rm-${barKey(b)}`}
              x1={px(x1)} y1={py(y1)} x2={px(x2)} y2={py(y2)}
              stroke="var(--removed)" strokeWidth={5} strokeDasharray="4 6" strokeLinecap="round"
            />
          );
        })}

        {/* 원래 막대 */}
        {bars.map((b) => {
          const [x1, y1, x2, y2] = normalizeBar(b);
          const isNew = addedSet.has(barKey(b));
          return (
            <line
              key={`b-${barKey(b)}`}
              x1={px(x1)} y1={py(y1)} x2={px(x2)} y2={py(y2)}
              stroke={isNew ? "var(--added)" : "var(--pasta)"}
              strokeWidth={shown ? 4 : 6}
              strokeLinecap="round"
              strokeDasharray={shown ? "6 5" : undefined}
              opacity={shown ? 0.55 : 1}
            />
          );
        })}

        {/* 처진 모양 */}
        {shown &&
          bars.map((b) => {
            const [x1, y1, x2, y2] = normalizeBar(b);
            const d1 = disp.m.get(pointKey(x1, y1)) ?? { dx: 0, dy: 0 };
            const d2 = disp.m.get(pointKey(x2, y2)) ?? { dx: 0, dy: 0 };
            return (
              <line
                key={`d-${barKey(b)}`}
                x1={px(x1 + d1.dx)} y1={py(y1 + d1.dy)} x2={px(x2 + d2.dx)} y2={py(y2 + d2.dy)}
                stroke="var(--deflect)" strokeWidth={4} strokeLinecap="round"
              />
            );
          })}

        {/* 최대 처짐 표시 */}
        {shown && result && result.stable && result.maxDeflection.value > 0 && (() => {
          const [x, y] = result.maxDeflection.node.split(",").map(Number);
          const d = disp.m.get(result.maxDeflection.node)!;
          return (
            <g>
              <circle cx={px(x + d.dx)} cy={py(y + d.dy)} r={9} fill="none" stroke="var(--deflect)" strokeWidth={2.5} />
              <line x1={px(x)} y1={py(y)} x2={px(x + d.dx)} y2={py(y + d.dy)} stroke="var(--deflect)" strokeWidth={1.5} strokeDasharray="2 3" />
            </g>
          );
        })()}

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
              const near =
                sel && !isSel && Math.abs(sel[0] - x) <= 1 && Math.abs(sel[1] - y) <= 1;
              const willRemove = near && barSet.has(barKey([sel![0], sel![1], x, y]));
              return (
                <g key={`h${x}${y}`} onClick={() => clickPoint(x, y)} className="cursor-pointer">
                  <circle cx={px(x)} cy={py(y)} r={20} fill="transparent" />
                  {isSel && <circle cx={px(x)} cy={py(y)} r={11} fill="none" stroke="var(--ink)" strokeWidth={3} />}
                  {near && (
                    <circle
                      cx={px(x)} cy={py(y)} r={7}
                      fill={willRemove ? "var(--removed)" : "var(--added)"} opacity={0.5}
                    />
                  )}
                </g>
              );
            }),
          )}
      </svg>
      {unstable && result && !result.stable && (
        <p className="note note-warn">
          구조가 흔들려요. 삼각형이 되도록 막대를 확인해 볼까요?
          {result.detail ? <span className="block text-xs opacity-70 mt-1">({result.detail})</span> : null}
        </p>
      )}
      {disp.clipped && <p className="note">너무 많이 처져서 그림을 일부 줄여서 그렸어요.</p>}
    </figure>
  );
}
