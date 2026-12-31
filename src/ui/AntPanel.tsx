import type { AntInfo } from "../sim/colony";
import { Load } from "../sim/ants/ants";

const STATE: Record<AntInfo["state"], string> = {
  IDLE: "쉴 곳으로 가는 중",
  RESTING: "쉬는 중",
  MOVING: "이동 중",
  FORAGING: "먹이를 모으는 중",
  CARRYING: "나르는 중",
  DIGGING: "흙을 파는 중",
  EXPLORING: "탐험 중",
};
const GOAL: Record<AntInfo["goal"], string> = {
  rest: "쉬는 곳",
  dig: "팔 곳",
  store: "저장할 곳",
  dump: "바깥 흙더미",
  pile: "바닥에 놓인 짐",
  explore: "안 가 본 땅",
  seed: "씨앗 더미",
  leaf: "잎 무더기",
  sap: "수액 방울",
};
const CARRY = { [Load.None]: "없음", [Load.Food]: "먹이", [Load.Soil]: "흙", [Load.Special]: "특수 자원" };

export function AntPanel({ ant, onClose }: { ant: AntInfo; onClose: () => void }) {
  const eager = ant.threshold < 0.33 ? "부지런함" : ant.threshold < 0.67 ? "보통" : "느긋함";
  return (
    <aside className="panel" aria-label="개미 상세정보">
      <h2>일꾼 {ant.id}번</h2>
      <button className="close" aria-label="닫기" onClick={onClose}>
        ×
      </button>
      <dl>
        <dt>지금</dt>
        <dd>
          {STATE[ant.state]}
          {ant.state === "DIGGING" && ` ${Math.floor(ant.progress * 100)}%`}
        </dd>
        <dt>목적지</dt>
        <dd>{GOAL[ant.goal]}</dd>
        <dt>짐</dt>
        <dd>{CARRY[ant.load]}</dd>
        <dt>나른 횟수</dt>
        <dd>{ant.trips}번</dd>
        <dt>성향</dt>
        <dd>{eager}</dd>
      </dl>
    </aside>
  );
}
