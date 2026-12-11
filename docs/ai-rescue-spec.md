# AI 구조대 연결 규격서 — BRIDGE LAB(1~2차시)용

> 받는 사람: AI 구조대 담당(동녘) · 보내는 사람: BRIDGE LAB 담당(인애)
> 규격 이름: `bridge-lab/1` · 코드: `lib/rescue/` · 모의 데이터: `mock-data/ai-rescue/`

## 1. AI 구조대가 BRIDGE LAB에서 하는 일

BRIDGE LAB은 모둠이 **제한 시간(기본 10분) 안에 재료 예산(기본 44칸)으로 다리를 설계**하고, 발표한 뒤,
**모든 모둠의 다리에 차(경차→승용차→SUV→버스→트럭→덤프트럭)를 동시에 보내** 어느 다리가 끝까지 버티는지 보는 수업이다.

AI 구조대는 학생 화면 오른쪽의 보라색 패널에 나타나서

- **설계 중**: 흔들리는 칸, 매달린 막대, 재료 초과, 가장 힘든 막대를 **경고·힌트·질문**으로 알려 주고
- **결과 후**: 무너진 막대를 짚고 "왜 그 막대였을까?"를 묻는다.

계산(구조해석)은 BRIDGE LAB이 모두 해서 넘겨준다. **AI 구조대는 계산하지 않고, 받은 결과를 학생 눈높이의 말로 바꾸는 역할**이다.

## 2. 언제 불리는가

| 시점 | stage | 빈도 |
|---|---|---|
| 학생이 막대를 놓거나 빼거나, "우리 다리의 비밀"을 고칠 때 | `design` | 변화가 멈추고 0.4초 뒤 1번 (디바운스) |
| 결과 화면이 열릴 때 | `result` | 1번 |

`present`, `test` 단계에서는 부르지 않는다(발표·다 함께 시험에 집중).

## 3. 연결 방법 (한 줄 교체)

```ts
// lib/rescue/index.ts
import { mockRescue } from "./mockRescue";
export const rescueProvider: RescueProvider = mockRescue;   // ← 여기를 AI 구조대 함수로 바꾼다
export const RESCUE_IS_MOCK = true;                          // ← false로 바꾸면 "연습용" 표시가 사라진다
```

```ts
// 규격 (lib/rescue/types.ts)
type RescueProvider = (snapshot: BridgeSnapshot) => RescueMessage[] | Promise<RescueMessage[]>;
```

- 동기·비동기 모두 된다. **LLM을 쓰면 브라우저에서 직접 부르지 말고** Next.js Route Handler(`app/api/rescue/route.ts`)를 만들어 서버에서 부른다. API 키는 서버 환경변수에만 둔다.
- 응답은 **2초 안**을 권장한다. 실패하거나 늦으면 `mockRescue(snapshot)` 결과로 대신 보여 주면 수업이 멈추지 않는다.
- 같은 snapshot에는 같은 메시지를 주는 것이 좋다(학생이 막대를 안 바꿨는데 말이 바뀌면 혼란).

## 4. 입력: `BridgeSnapshot`

전체 타입은 `lib/rescue/types.ts`. 핵심만:

| 필드 | 뜻 |
|---|---|
| `stage` | `"design"` 또는 `"result"` |
| `group.label` | "3모둠" (개인정보 없음) |
| `design.nodes[]` | `id: "x,y"`, `position: [x, y]`(격자, y=0이 상판), `kind: deck/support/drawing` |
| `design.elements[]` | `id: "e0"…`, `nodeI`, `nodeJ`, `kind: deck/drawn`, `length`(칸). **배열 순서 = 화면 막대 순서** |
| `design.supports` | 왼쪽 `0,0` 고정(pin), 오른쪽 `6,0` 굴림(roller) |
| `design.materialUsed / materialBudget` | 쓴 재료 / 예산 (상판 제외, 막대 길이 합) |
| `design.reason` | 학생이 쓴 "우리 다리의 비밀" (한 줄) |
| `analysis.status` | `stable` / `unstable` (흔들려서 차가 못 지나감) |
| `analysis.openPanels[]` | 대각선 없는 네모 칸의 막대 id 4개씩 |
| `analysis.danglingElementIds` | 한쪽 끝만 붙은 막대 (계산에서는 빠짐) |
| `analysis.maxDeflection` | 승용차가 지날 때 가장 많이 내려간 점, `index`(예시 다리 = 100) |
| `analysis.elements[]` | 막대별 `maxTension`, `maxCompression`, `capacityTension`, `capacityCompression`(길수록 작음), `utilizationRef`(승용차 기준 한계 대비 비율, 1 넘으면 무너짐), `governing`(`member-strength`/`buckling`) |
| `analysis.crossing` | `status`(`complete`/`collapsed`/`unstable`), `level`(버틴 차 수 0~6), `passedVehicleIds`, `failure`(`vehicleId`, `frontX`, `elementId`, `kind`) |
| `history[]` | 설계 중 "미리 시험" 기록 (시각, 재료, 처짐 지수, 안정 여부) |

힘·강도는 **비교용 상대값**(단위 없음)이다. 학생에게 숫자로 말하지 않는다.

## 5. 출력: `RescueMessage[]`

| 필드 | 뜻 |
|---|---|
| `id` | 메시지 구분용 (같은 상황이면 같은 id 권장) |
| `level` | `warning`(사실 경고) · `hint`(어디를 볼지) · `question`(왜?) · `praise`(칭찬+다음 도전) |
| `title` | 15자 안팎 짧은 제목 |
| `text` | 1~2문장 |
| `targets.elementIds` | 그림에서 **보라색으로 반짝일 막대** (학생이 메시지를 누르면 강조) |
| `trigger` | 어떤 판단에서 나왔는지 (기록·디버깅용, 예: `open-panel`, `failure:buckling`) |

화면에는 **최대 3개**까지 보여 준다. 위에 있을수록 중요하다.

## 6. 꼭 지킬 원칙 (학생 주도성)

1. **정답 위치를 말하지 않는다.** ✕ "가운데에 대각선을 놓으세요" → ○ "이 칸이 모양을 지키려면 무엇이 필요할까요?"
2. **숫자를 말하지 않는다.** 힘·강도·처짐 지수는 판단에만 쓰고 말에는 넣지 않는다. (`tests/rescue.test.ts`가 숫자 포함 여부를 검사함)
3. **설계 중에는 시험 결과를 미리 알려 주지 않는다.** `crossing.level`을 "트럭에서 무너질 거예요"처럼 말하면 다 함께 시험의 긴장감이 사라진다. 위험한 막대를 **가리키는** 것까지만.
4. **학생 말을 근거로 묻는다.** `design.reason`의 표현을 가져와 질문하면 좋다. 예: 비밀이 "삼각형을 많이 넣었다"인데 openPanels가 있으면 → "삼각형을 많이 넣었다고 했는데, 아직 네모로 남은 칸이 있어요. 어디일까요?"
5. **한 번에 한 가지씩.** 경고가 여러 개면 가장 큰 문제(흔들림 > 매달림 > 재료 초과 > 약한 막대) 순서로.
6. **결과 후에는 실패를 탐구 거리로.** 무너진 막대(`failure.elementId`)를 가장 먼저 짚고, 길이·방향·위치를 살펴보게 한다.

## 7. 모의 데이터 (`mock-data/ai-rescue/`)

모두 **실제 계산으로 만든** 값이다. 각 파일 = `{ title, note, snapshot, exampleMessages }` (`exampleMessages`는 임시 규칙 구조대의 답 — 참고용).

| 파일 | 상황 | 상태 |
|---|---|---|
| `01-deck-only.json` | 아무것도 안 놓음 | unstable |
| `02-square-panels.json` | 네모 칸만 있는 다리 | unstable, openPanels 4 |
| `03-dangling-member.json` | 한쪽만 붙은 막대 | stable, dangling 1 |
| `04-long-compression.json` | 누르는 긴 막대 사용 | stable, buckling 위험 |
| `05-basic-truss-result.json` | 기본 트러스, 시험 후 | 버스까지, 트럭에서 붕괴 |
| `06-deep-complete-result.json` | 깊게 잘 짠 다리, 시험 후 | 덤프트럭 완주 |
| `07-over-budget.json` | 재료 예산 초과 | stable, 예산 초과 |

다시 만들기: `npx tsx scripts/gen-rescue-mocks.ts`

## 8. drawone(3~4차시)과 용어 맞춤

| BRIDGE LAB (2D) | drawone `app/analysis/types.ts` (3D) |
|---|---|
| `design.nodes[].id/position/kind` | `AnalysisNode.id/position/kind` |
| `design.elements[].nodeI/nodeJ/kind` | `FrameElement.nodeI/nodeJ/kind` |
| `analysis.elements[].utilizationRef` | `ElementForces.utilization` |
| `failure.kind`: `member-strength` / `buckling` | `FailureEvent.kind`: `member-strength` / `buckling` / `joint-strength` |
| `crossing.status`: `complete` / `collapsed` / `unstable` | `BridgeSimulationResult.status` (같은 이름 + `numerical-error` 등) |

AI 구조대가 3~4차시에서도 같은 `RescueMessage` 형식으로 답하면, 두 화면에서 같은 패널 부품을 쓸 수 있다.

## 9. 확인 방법

```bash
npm test          # tests/rescue.test.ts: 규격, 숫자·지시 금지, 결과 단계에서 실패 막대 우선
npm run dev       # /play 에서 설계하면 오른쪽 보라 패널에 메시지가 나옴
```
