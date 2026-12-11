// 상판 위를 지나가는 차 그림 (단순한 평면 도형)
import type { Vehicle } from "@/lib/vehicles";

const PALETTE: Record<string, { body: string; trim: string }> = {
  mini: { body: "#8fc9b9", trim: "#4f8f80" },
  car: { body: "#5b8fd1", trim: "#2f5f9f" },
  suv: { body: "#6f9a5a", trim: "#47703a" },
  bus: { body: "#f0c24b", trim: "#b98a1a" },
  truck: { body: "#d7704f", trim: "#9f4428" },
  dump: { body: "#e09a3a", trim: "#9c6312" },
};

export default function VehicleShape({
  v,
  frontX,
  px,
  deckY,
  unit,
}: {
  v: Vehicle;
  frontX: number;
  px: (x: number) => number;
  deckY: (x: number) => number;
  unit: number;
}) {
  const axleSpan = Math.max(...v.axles.map((a) => a.offset));
  const overhang = (v.length - axleSpan) / 2;
  const x0 = frontX - axleSpan - overhang; // 차 뒤 끝
  const x1 = frontX + overhang; // 차 앞 끝
  const yB = deckY(x0);
  const yF = deckY(x1);
  const wheelR = v.id === "bus" || v.id === "truck" || v.id === "dump" ? 7 : 6;
  const axleY = (yB + yF) / 2 - wheelR; // 바퀴 중심 높이
  const angle = (Math.atan2(yF - yB, (x1 - x0) * unit) * 180) / Math.PI;
  const L = (x1 - x0) * unit;
  const c = PALETTE[v.id] ?? PALETTE.car;
  const cx = px(x0);

  // 차 몸체 (왼쪽=뒤, 오른쪽=앞, 오른쪽으로 달림)
  let body: React.ReactNode;
  if (v.id === "bus") {
    body = (
      <g>
        <rect x={0} y={-30} width={L} height={26} rx={5} fill={c.body} stroke="var(--ink)" strokeWidth={1.5} />
        {Array.from({ length: Math.max(3, Math.floor(L / 20)) }).map((_, i, arr) => (
          <rect key={i} x={6 + (i * (L - 16)) / arr.length} y={-25} width={(L - 16) / arr.length - 4} height={9} rx={1.5} fill="#e9f2fb" stroke={c.trim} strokeWidth={1} />
        ))}
      </g>
    );
  } else if (v.id === "truck") {
    body = (
      <g>
        <rect x={0} y={-32} width={L * 0.68} height={28} rx={2} fill="#f3eee2" stroke="var(--ink)" strokeWidth={1.5} />
        <path d={`M ${L * 0.7} -4 V -22 L ${L * 0.86} -26 L ${L} -14 V -4 Z`} fill={c.body} stroke="var(--ink)" strokeWidth={1.5} />
        <rect x={L * 0.78} y={-22} width={L * 0.1} height={8} fill="#e9f2fb" stroke={c.trim} />
      </g>
    );
  } else if (v.id === "dump") {
    body = (
      <g>
        <path d={`M 0 -10 L 4 -30 H ${L * 0.66} L ${L * 0.64} -10 Z`} fill={c.body} stroke="var(--ink)" strokeWidth={1.5} />
        <rect x={2} y={-10} width={L * 0.68} height={6} fill={c.trim} stroke="var(--ink)" strokeWidth={1} />
        <path d={`M ${L * 0.72} -4 V -24 H ${L * 0.88} L ${L} -14 V -4 Z`} fill={c.body} stroke="var(--ink)" strokeWidth={1.5} />
        <rect x={L * 0.76} y={-21} width={L * 0.1} height={7} fill="#e9f2fb" stroke={c.trim} />
      </g>
    );
  } else {
    const roof = v.id === "suv" ? -28 : v.id === "mini" ? -26 : -24;
    body = (
      <g>
        <path
          d={`M 2 -4 V -13 Q 4 -16 ${L * 0.22} -17 L ${L * 0.32} ${roof} H ${L * 0.68} L ${L * 0.8} -17 Q ${L - 2} -16 ${L - 2} -11 V -4 Z`}
          fill={c.body} stroke="var(--ink)" strokeWidth={1.5} strokeLinejoin="round"
        />
        <path d={`M ${L * 0.36} -17 L ${L * 0.41} ${roof + 4} H ${L * 0.62} L ${L * 0.7} -17 Z`} fill="#e9f2fb" stroke={c.trim} strokeWidth={1} />
      </g>
    );
  }

  return (
    <g transform={`translate(${cx} ${axleY}) rotate(${angle})`} aria-label={v.name}>
      {body}
      {v.axles.map((a, i) => {
        const wx = (frontX - a.offset - x0) * unit;
        return (
          <g key={i}>
            <circle cx={wx} cy={0} r={wheelR} fill="#2b2f3a" />
            <circle cx={wx} cy={0} r={wheelR * 0.4} fill="#c9ccd3" />
          </g>
        );
      })}
    </g>
  );
}
