// AI 구조대 연결 지점.
// 동녘 님의 AI 구조대가 준비되면 아래 provider 한 줄만 바꾸면 된다. (RescueProvider 규격: ./types.ts)
import { mockRescue } from "./mockRescue";
import type { RescueProvider } from "./types";

export const rescueProvider: RescueProvider = mockRescue;
export const RESCUE_IS_MOCK = true;

export * from "./types";
export { buildSnapshot } from "./snapshot";
