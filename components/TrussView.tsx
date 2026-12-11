"use client";
// 격자 위 다리를 그린다: 편집, 처진 모양(같은 배율), 지나가는 차, 부러진 막대, 무너지는 장면.
import { useState } from "react";
import { GRID, barKey, isAllowedBar, isDeckBar, normalizeBar, pointKey, type Bar } from "@/lib/bridge";
import { crossingScale, type Vehicle } from "@/lib/vehicles";
import VehicleShape from "./VehicleShape";

const U = 80; // 격자 한 칸(px)
const OX = 70;
const TOP = 30;
const OY = TOP + U * GRID.height; // 상판 높이
const W = OX * 2 + U * GRID.width;
const H = OY + 120;
const MAX_DRAW = 1.6; // 처짐 그림 최대 이동량(칸)
const RIVER_Y = -1.35; // 무너진 다리가 떨어지는 강물 높이(칸)

const px = (x: number) => OX + U * x;
const py = (y: number) => OY - U * y;

export type DispMap = Map<string, { ux: number; uy: number }>;

export interface TrussViewProps {
  bars: Bar[];
  disp?: DispMap | null;
  vehicle?: { v: Vehicle; frontX: number } | null;
  brokenMember?: number | null; // bars 배열 순번
  collapseT?: number; // 0~1: 무너지는 정도
  editable?: boolean;
  onToggleBar?: (bar: Bar) => void;
  canAdd?: (bar: Bar) => boolean;
  label?: React.ReactNode;
  compact?: boolean; // 여러 다리를 한 화면에 놓을 때
  dim?: boolean;
  highlight?: number[]; // AI 구조대가 가리키는 막대(bars 순번)
}

export default function TrussView({
  bars,
  disp,
  vehicle,
  brokenMember = null,
  collapseT = 0,
  editable,
  onToggleBar,
  canAdd,
  label,
  compact,
  dim,
  highlight = [],
}: TrussViewProps) {
  const [sel, setSel] = useState<[number, number] | null>(null);
  const scale = crossingScale();

  // 무너질 때 점마다 떨어지는 양 (가운데일수록 많이, 양 끝 지지점은 고정)
  const drop = (x: number) => {
    if (collapseT <= 0) return 0;
    const w = Math.max(0, Math.sin((Math.PI * x) / GRID.width));
    return 2.4 * collapseT * collapseT * (0.25 + w);
  };

  const draw = new Map<string, { dx: number; dy: number }>();
  if (disp) {
    for (const [k, d] of disp) {
      let dx = d.ux * scale;
      let dy = d.uy * scale;
      const mag = Math.hypot(dx, dy);
      if (mag > MAX_DRAW) {
        dx *= MAX_DRAW / mag;
        dy *= MAX_DRAW / mag;
      }
      draw.set(k, { dx, dy });
    }
  }
  const shown = !!disp || collapseT > 0;
  const posOf = (x: number, y: number): [number, number] => {
    const d = draw.get(pointKey(x, y)) ?? { dx: 0, dy: 0 };
    const isSupport = y === 0 && (x === 0 || x === GRID.width);
    let yy = y + d.dy - (isSupport ? 0 : drop(x));
    yy = Math.max(yy, RIVER_Y);
    return [px(x + d.dx), py(yy)];
  };
  const deckY = (x: number) => {
    if (x <= 0 || x >= GRID.width) return py(0);
    const i = Math.floor(x);
    const t = x - i;
    const a = posOf(i, 0)[1];
    const b = posOf(i + 1, 0)[1];
    return a * (1 - t) + b * t;
  };

  const barSet = new Set(bars.map(barKey));

  function clickPoint(x: number, y: number) {
    if (!editable || !onToggleBar) return;
    if (!sel) return setSel([x, y]);
    const [sx, sy] = sel;
    if (sx === x && sy === y) return setSel(null);
    if (isAllowedBar(sx, sy, x, y)) {
      const b = normalizeBar([sx, sy, x, y]);
      if (!isDeckBar(b)) onToggleBar(b);
      setSel(null);
    } else {
      setSel([x, y]);
    }
  }

  return (
    <figure className={`truss-figure ${dim ? "opacity-60" : ""}`}>
      {label && <figcaption className="truss-label">{label}</figcaption>}
      <svg viewBox={`0 0 ${W} ${H}`} className="w-full h-auto select-none touch-manipulation" role="img" aria-label="교량 그림">
        {/* 강 */}
        <rect x={px(0)} y={py(RIVER_Y) - 6} width={U * GRID.width} height={H - py(RIVER_Y) + 6} fill="var(--water-fill)" />
        <path d={`M ${px(0)} ${py(RIVER_Y) - 6} q 40 -8 80 0 t 80 0 t 80 0 t 80 0 t 80 0 t 80 0`} fill="none" stroke="var(--water)" strokeWidth={2} />
        {/* 양쪽 땅과 도로 */}
        <g fill="var(--ground)" stroke="var(--ink)" strokeWidth={2}>
          <path d={`M 0 ${py(0) + 4} H ${px(0) + 4} L ${px(0) - 18} ${H} H 0 Z`} />
          <path d={`M ${W} ${py(0) + 4} H ${px(GRID.width) - 4} L ${px(GRID.width) + 18} ${H} H ${W} Z`} />
        </g>
        <g stroke="var(--road)" strokeWidth={6} strokeLinecap="round">
          <line x1={0} y1={py(0)} x2={px(0)} y2={py(0)} />
          <line x1={px(GRID.width)} y1={py(0)} x2={W} y2={py(0)} />
        </g>

        {/* 격자점 */}
        {!compact &&
          Array.from({ length: GRID.width + 1 }).flatMap((_, x) =>
            Array.from({ length: GRID.height + 1 }).map((__, y) => (
              <circle key={`g${x}${y}`} cx={px(x)} cy={py(y)} r={editable ? 4 : 2.5} fill="var(--grid)" />
            )),
          )}

        {/* 원래 모양 (처짐이 보일 때는 흐린 점선) */}
        {shown &&
          bars.map((b) => {
            const [x1, y1, x2, y2] = normalizeBar(b);
            return (
              <line key={`o-${barKey(b)}`} x1={px(x1)} y1={py(y1)} x2={px(x2)} y2={py(y2)}
                stroke="var(--member-ghost)" strokeWidth={3} strokeDasharray="5 6" strokeLinecap="round" />
            );
          })}

        {/* AI 구조대 강조 */}
        {highlight.map((i) => {
          const b = bars[i];
          if (!b) return null;
          const [x1, y1, x2, y2] = normalizeBar(b);
          const [ax, ay] = shown ? posOf(x1, y1) : [px(x1), py(y1)];
          const [bx, by] = shown ? posOf(x2, y2) : [px(x2), py(y2)];
          return (
            <line key={`hl-${i}`} x1={ax} y1={ay} x2={bx} y2={by} stroke="var(--rescue)" strokeWidth={22} strokeLinecap="round" opacity={0.45}>
              <animate attributeName="opacity" values="0.15;0.6;0.15" dur="1.4s" repeatCount="indefinite" />
            </line>
          );
        })}

        {/* 막대 */}
        {bars.map((b, i) => {
          const [x1, y1, x2, y2] = normalizeBar(b);
          const [ax, ay] = shown ? posOf(x1, y1) : [px(x1), py(y1)];
          const [bx, by] = shown ? posOf(x2, y2) : [px(x2), py(y2)];
          const deck = isDeckBar(b);
          const color = deck ? "var(--deck)" : shown ? "var(--member-loaded)" : "var(--member)";
          if (brokenMember === i) {
            const gap = 0.12 + collapseT * 0.25;
            const mx = (ax + bx) / 2;
            const my = (ay + by) / 2;
            return (
              <g key={`b-${barKey(b)}`}>
                <line x1={ax} y1={ay} x2={mx - (bx - ax) * gap} y2={my - (by - ay) * gap + collapseT * 18} stroke="var(--danger)" strokeWidth={7} strokeLinecap="round" />
                <line x1={mx + (bx - ax) * gap} y1={my + (by - ay) * gap + collapseT * 18} x2={bx} y2={by} stroke="var(--danger)" strokeWidth={7} strokeLinecap="round" />
                <g transform={`translate(${mx} ${my - 4})`}>
                  <path d="M -14 -14 L 14 14 M 14 -14 L -14 14" stroke="var(--ink)" strokeWidth={5} strokeLinecap="round" />
                  <circle r={22} fill="none" stroke="var(--danger)" strokeWidth={3} />
                </g>
              </g>
            );
          }
          return (
            <line key={`b-${barKey(b)}`} x1={ax} y1={ay} x2={bx} y2={by}
              stroke={color} strokeWidth={deck ? 10 : 7} strokeLinecap="round" />
          );
        })}

        {/* 지지대: 왼쪽 고정, 오른쪽 굴림 */}
        <g stroke="var(--ink)" strokeWidth={2.5} fill="var(--paper-2)">
          <path d={`M ${px(0)} ${py(0)} l -15 26 h 30 z`} />
          <path d={`M ${px(GRID.width)} ${py(0)} l -15 20 h 30 z`} />
          <circle cx={px(GRID.width) - 8} cy={py(0) + 26} r={4.5} />
          <circle cx={px(GRID.width) + 8} cy={py(0) + 26} r={4.5} />
        </g>

        {/* 차 */}
        {vehicle && (
          <g transform={collapseT > 0 ? `rotate(${collapseT * 18} ${px(vehicle.frontX)} ${deckY(vehicle.frontX)})` : undefined}>
            <VehicleShape v={vehicle.v} frontX={vehicle.frontX} px={px} deckY={deckY} unit={U} />
          </g>
        )}

        {collapseT > 0.3 && (
          <g opacity={Math.min(1, (collapseT - 0.3) * 2)}>
            <rect x={W / 2 - 120} y={TOP + 6} width={240} height={50} rx={10} fill="var(--danger)" />
            <text x={W / 2} y={TOP + 40} textAnchor="middle" fontSize={26} fontWeight={900} fill="#fff">무너졌어요!</text>
          </g>
        )}

        {/* 편집: 점 누르기 */}
        {editable &&
          Array.from({ length: GRID.width + 1 }).flatMap((_, x) =>
            Array.from({ length: GRID.height + 1 }).map((__, y) => {
              const isSel = sel && sel[0] === x && sel[1] === y;
              const target = sel && !isSel && isAllowedBar(sel[0], sel[1], x, y);
              const b = target ? normalizeBar([sel![0], sel![1], x, y]) : null;
              const exists = b && barSet.has(barKey(b));
              const deck = b && isDeckBar(b);
              const addable = b && !exists && !deck && (!canAdd || canAdd(b));
              return (
                <g key={`h${x}${y}`} onClick={() => clickPoint(x, y)} className="cursor-pointer">
                  <circle cx={px(x)} cy={py(y)} r={24} fill="transparent" />
                  {isSel && <circle cx={px(x)} cy={py(y)} r={13} fill="var(--select)" opacity={0.35} stroke="var(--ink)" strokeWidth={3} />}
                  {target && !deck && (exists || addable) && (
                    <circle cx={px(x)} cy={py(y)} r={9} fill={exists ? "var(--danger)" : "var(--ok)"} opacity={0.6} />
                  )}
                </g>
              );
            }),
          )}
      </svg>
    </figure>
  );
}

export const TRUSS_VIEW_SIZE = { W, H };
