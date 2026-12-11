// 임시 AI 구조대 (규칙 기반). 동녘 님의 AI 구조대 모듈이 준비되면 lib/rescue/index.ts에서 교체한다.
// 원칙: 정답 위치·수치를 말하지 않는다. 경고는 사실만, 힌트는 "어디를 볼지", 질문은 "왜"를 묻는다.
import type { BridgeSnapshot, RescueMessage } from "./types";

export function mockRescue(s: BridgeSnapshot): RescueMessage[] {
  const out: RescueMessage[] = [];
  const drawn = s.design.elements.filter((e) => e.kind === "drawn");
  const a = s.analysis;

  if (drawn.length === 0) {
    return [
      {
        id: "start",
        level: "hint",
        title: "어디서부터 시작할까요?",
        text: "상판만으로는 차가 지나갈 수 없어요. 상판 위나 아래 어디에 막대를 더하면 상판을 받쳐 줄 수 있을까요?",
        trigger: "no-drawn-elements",
      },
    ];
  }

  if (a.danglingElementIds.length) {
    out.push({
      id: "dangling",
      level: "warning",
      title: "한쪽만 붙은 막대가 있어요",
      text: "끝이 아무 데도 연결되지 않은 막대는 힘을 전하지 못해요. 표시된 막대의 끝을 확인해 보세요.",
      targets: { elementIds: a.danglingElementIds },
      trigger: "dangling-element",
    });
  }

  if (a.openPanels.length) {
    out.push({
      id: "open-panel",
      level: "warning",
      title: "흔들리는 네모 칸이 있어요",
      text: "네 변으로만 된 칸은 옆으로 밀면 찌그러져요. 이 칸이 모양을 지키려면 무엇이 필요할까요?",
      targets: { elementIds: a.openPanels.flatMap((p) => p.elementIds) },
      trigger: "open-panel",
    });
  }

  if (a.status === "unstable") {
    if (!a.openPanels.length) {
      out.push({
        id: "unstable",
        level: "warning",
        title: "다리가 흔들려요",
        text: "지금 모양은 차가 올라가면 움직여 버려요. 손가락으로 점 하나를 밀어 본다고 상상해 보세요. 어느 점이 쉽게 움직일까요?",
        trigger: "unstable",
      });
    }
    return out;
  }

  const ratio = s.design.materialUsed / s.design.materialBudget;
  if (ratio > 1) {
    out.push({
      id: "over-budget",
      level: "warning",
      title: "재료가 부족해요",
      text: "재료 예산을 넘었어요. 꼭 필요하지 않은 막대가 있는지 찾아보세요.",
      trigger: "over-budget",
    });
  } else if (ratio > 0.9) {
    out.push({
      id: "budget-near",
      level: "hint",
      title: "재료가 거의 다 떨어졌어요",
      text: "남은 재료로 어디를 보강하는 게 가장 효과가 클까요?",
      trigger: "budget-near",
    });
  }

  // 가장 위험한 막대 (기준 차 기준)
  const sorted = [...a.elements].sort((x, y) => y.utilizationRef - x.utilizationRef);
  const worst = sorted[0];
  if (worst && worst.utilizationRef > 0.45) {
    const el = s.design.elements.find((e) => e.id === worst.id);
    const long = (el?.length ?? 1) > 1.2;
    out.push({
      id: "weakest",
      level: worst.governing === "buckling" ? "hint" : "question",
      title: worst.governing === "buckling" ? "휘어 꺾이기 쉬운 막대가 있어요" : "가장 힘든 막대는 어디일까요?",
      text:
        worst.governing === "buckling"
          ? `표시된 막대는 누르는 힘을 받고 있어요.${long ? " 긴 막대일수록 쉽게 휘어요." : ""} 이 막대가 받는 힘을 나눠 가질 방법이 있을까요?`
          : "표시된 막대가 가장 큰 힘을 받고 있어요. 이 막대는 다리에서 어떤 일을 하고 있을까요?",
      targets: { elementIds: [worst.id] },
      trigger: `weakest:${worst.governing}`,
    });
  }

  if (s.stage === "result" && a.crossing.failure) {
    out.unshift({
      id: "failure",
      level: "question",
      title: "여기서 무너졌어요",
      text:
        a.crossing.failure.kind === "buckling"
          ? "표시된 막대가 눌려서 휘어 꺾였어요. 왜 하필 이 막대였을까요? 길이와 방향을 살펴보세요."
          : "표시된 막대가 당겨지다 끊어졌어요. 이 막대에 힘이 몰린 이유는 무엇일까요?",
      targets: { elementIds: [a.crossing.failure.elementId] },
      trigger: `failure:${a.crossing.failure.kind}`,
    });
  }

  if (s.stage === "result" && a.crossing.status === "complete") {
    out.push({
      id: "complete",
      level: "praise",
      title: "모든 차를 버텼어요!",
      text: "이제 재료를 줄여 볼까요? 어떤 막대를 빼도 버틸 수 있을지 예상해 보세요.",
      trigger: "complete",
    });
  }

  return out.slice(0, 3);
}
