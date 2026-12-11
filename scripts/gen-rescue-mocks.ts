// AI 구조대 개발용 모의 데이터 만들기: 실제 계산 결과로 시나리오별 BridgeSnapshot + 예시 메시지를 JSON으로 저장
// 실행: npx tsx scripts/gen-rescue-mocks.ts
import fs from "node:fs";
import path from "node:path";
import { DECK_BARS, TEMPLATES, type Bar } from "../lib/bridge";
import { buildSnapshot } from "../lib/rescue/snapshot";
import { mockRescue } from "../lib/rescue/mockRescue";

const lv = (y: number) => [0, 1, 2, 3, 4, 5].map((x) => [x, y, x + 1, y] as Bar);
const vt = (y: number) => [0, 1, 2, 3, 4, 5, 6].map((x) => [x, y, x, y + 1] as Bar);
const dg = (y: number) => [[0, y + 1, 1, y], [1, y + 1, 2, y], [2, y + 1, 3, y], [3, y, 4, y + 1], [4, y, 5, y + 1], [5, y, 6, y + 1]] as Bar[];
const P = TEMPLATES.pratt.design.bars;
const SQUARE: Bar[] = [...DECK_BARS, ...[1, 2, 3, 4, 5].map((x) => [x, 0, x, 1] as Bar), ...[1, 2, 3, 4].map((x) => [x, 1, x + 1, 1] as Bar), [0, 0, 1, 1], [5, 1, 6, 0]];
const LONG: Bar[] = [...DECK_BARS, ...[1, 2, 3, 4].map((x) => [x, 1, x + 1, 1] as Bar), ...[1, 2, 3, 4, 5].map((x) => [x, 0, x, 1] as Bar), [0, 0, 1, 1], [5, 1, 6, 0], [1, 1, 3, 0], [3, 0, 5, 1], [2, 1, 3, 0], [3, 0, 4, 1]];
const DEEP: Bar[] = [...DECK_BARS, ...vt(0), ...vt(1), ...lv(1), ...lv(2), ...dg(0), ...dg(1)];

const scenarios: { file: string; title: string; stage: "design" | "result"; bars: Bar[]; reason: string; note: string; budget?: number }[] = [
  { file: "01-deck-only.json", title: "아무것도 안 놓음", stage: "design", bars: DECK_BARS, reason: "", note: "설계 시작 직후. drawn 막대 0개, unstable." },
  { file: "02-square-panels.json", title: "네모 칸만 있는 다리", stage: "design", bars: SQUARE, reason: "튼튼해 보이게 네모로 만들었다", note: "openPanels 4개. 흔들림(mechanism)." },
  { file: "03-dangling-member.json", title: "한쪽만 붙은 막대", stage: "design", bars: [...P, [3, 1, 3, 2]], reason: "가운데를 높이려고 했다", note: "danglingElementIds 1개. 나머지는 안정." },
  { file: "04-long-compression.json", title: "누르는 긴 막대 사용", stage: "design", bars: LONG, reason: "긴 막대로 재료를 아꼈다", note: "governing=buckling인 긴 막대가 가장 위험." },
  { file: "05-basic-truss-result.json", title: "기본 트러스, 시험 후", stage: "result", bars: P, reason: "삼각형을 많이 넣었다", note: "버스까지 통과, 트럭에서 무너짐(failure 포함)." },
  { file: "06-deep-complete-result.json", title: "깊게 잘 짠 다리, 시험 후", stage: "result", bars: DEEP, reason: "양쪽 끝에 기둥을 세우고 2층으로 쌓았다", note: "덤프트럭까지 완주. 재료 43칸." },
  { file: "07-over-budget.json", title: "재료 예산 초과", stage: "design", bars: [...DEEP, [0, 2, 0, 3], [0, 3, 1, 3]], reason: "", note: "materialUsed > materialBudget. (시험에서는 실격 처리)" },
];

const outDir = path.join(process.cwd(), "mock-data", "ai-rescue");
fs.mkdirSync(outDir, { recursive: true });
const index: unknown[] = [];
for (const s of scenarios) {
  const snapshot = buildSnapshot({ bars: s.bars, stage: s.stage, groupLabel: "3모둠", materialBudget: s.budget ?? 44, reason: s.reason });
  snapshot.createdAt = "2026-12-11T10:00:00.000Z"; // 파일이 매번 바뀌지 않도록 고정
  const data = { title: s.title, note: s.note, snapshot, exampleMessages: mockRescue(snapshot) };
  fs.writeFileSync(path.join(outDir, s.file), JSON.stringify(data, null, 2) + "\n");
  index.push({ file: s.file, title: s.title, stage: s.stage, status: snapshot.analysis.status, level: snapshot.analysis.crossing.level, note: s.note });
}
fs.writeFileSync(path.join(outDir, "index.json"), JSON.stringify(index, null, 2) + "\n");
console.log(`wrote ${scenarios.length} scenarios to ${outDir}`);
