import { Icon } from "./Icon";
import { BUILD, type BuildKind } from "../config/build";
import { ROOM_NAMES } from "../config/names";
import type { RoomInfo } from "../sim/colony";
import type { Command } from "../sim/game";
import { PROBLEMS } from "./words";

const ABOUT: Record<RoomInfo["kind"], string> = {
  queen: "여왕이 머물며 알을 낳습니다",
  nursery: "알과 유충을 돌봅니다",
  storage: "먹이를 쌓아 둡니다",
  rest: "일꾼이 쉬는 곳입니다. 다른 방보다 정원을 많이 늘립니다",
  waste: "쓰레기를 모읍니다. 개미가 100마리를 넘었는데 없으면 산란이 느려집니다",
};
const KINDS = Object.keys(BUILD.sizes) as BuildKind[];

export function RoomPanel({ room, send, onClose }: { room: RoomInfo; send: (c: Command) => void; onClose: () => void }) {
  const { expand } = room;
  const price = [expand.soil && `흙 ${expand.soil}`, expand.special && `특수 자원 ${expand.special}`].filter(Boolean).join(", ");
  const working = room.progress !== null;
  const building = working && !room.expanding;
  return (
    <aside className="panel" aria-label="방 상세정보">
      <h2>
        <Icon name={room.kind === "queen" ? "crown" : room.kind} size={20} /> {ROOM_NAMES[room.kind]} {room.level}단계
      </h2>
      <button className="close" aria-label="닫기" onClick={onClose}>
        <Icon name="close" size={18} />
      </button>
      <p>{ABOUT[room.kind]}</p>
      <dl>
        {working && (
          <>
            <dt>{building ? "짓는 중" : "넓히는 중"}</dt>
            <dd>{Math.floor(room.progress! * 100)}%</dd>
          </>
        )}
        {room.capacity > 0 && (
          <>
            <dt>{room.kind === "storage" ? "먹이" : "새끼"}</dt>
            <dd>
              {room.stored}/{room.capacity}
            </dd>
          </>
        )}
        <dt>개미</dt>
        <dd>{room.ants}마리</dd>
        {room.lodging > 0 && (
          <>
            <dt>왕국 정원</dt>
            <dd>+{room.lodging}</dd>
          </>
        )}
      </dl>
      {!building && (
        <button className="go" disabled={expand.problem !== undefined} onClick={() => send({ type: "expand", room: room.id })}>
          넓히기{price && ` (${price})`}
        </button>
      )}
      {!building && expand.problem && !room.expanding && <p className="small">{PROBLEMS[expand.problem]}</p>}
      <button aria-pressed={room.focus} onClick={() => send({ type: "focus", room: room.id, on: !room.focus })}>
        {building ? "먼저 짓기" : "먼저 쓰기"} {room.focus ? "켜짐" : "꺼짐"}
      </button>
      {room.kind !== "queen" && !building && (
        <label>
          쓰임
          <select value={room.kind} onChange={(e) => send({ type: "assign", room: room.id, kind: e.target.value as BuildKind })}>
            {KINDS.map((k) => (
              <option key={k} value={k}>
                {ROOM_NAMES[k]}
              </option>
            ))}
          </select>
        </label>
      )}
      {building && room.source === "player" && (
        <button
          onClick={() => {
            send({ type: "cancel", room: room.id });
            onClose();
          }}
        >
          공사 그만두기
        </button>
      )}
    </aside>
  );
}
