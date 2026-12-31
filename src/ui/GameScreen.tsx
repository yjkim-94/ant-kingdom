import { useCallback, useEffect, useRef, useState } from "react";
import { GameView, type Tool } from "../app/gameView";
import { fromSave, toSave } from "../save/format";
import { readSave, writeSave } from "../save/store";
import { Game, type Refusal } from "../sim/game";
import type { AntInfo } from "../sim/colony";
import { AntPanel } from "./AntPanel";
import { Minimap } from "./Minimap";

const REFUSED: Record<Refusal, string> = {
  unexplored: "아직 탐험하지 않은 곳입니다",
  rock: "암석은 팔 수 없습니다",
  root: "뿌리에 막혀 있습니다",
  water: "지하수가 고인 곳입니다",
  edge: "지도의 끝입니다",
};
const SAVE_EVERY = 5000;
const TOOLS: [Tool, string, string][] = [
  ["look", "보기", "개미를 누르면 하는 일을 볼 수 있습니다"],
  ["dig", "굴 파기", "파낼 곳을 누르거나 끌어 칠하세요. 이동은 두 손가락"],
  ["erase", "지우기", "표시한 곳을 문질러 지우세요. 이동은 두 손가락"],
];
const newSeed = () => crypto.getRandomValues(new Uint32Array(1))[0]!;
const text = (e: unknown) => (e instanceof Error ? e.message : String(e));

export function GameScreen() {
  const host = useRef<HTMLDivElement>(null);
  const [game, setGame] = useState<Game>();
  const [view, setView] = useState<GameView>();
  /** 밝혀지거나 파인 땅이 바뀐 횟수 */
  const [version, setVersion] = useState(0);
  /** 자원 등 군체의 상태가 바뀐 횟수. HUD를 다시 그리게 한다. */
  const [, setRevision] = useState(0);
  const [note, setNote] = useState("일꾼들이 지표로 나갈 입구를 뚫습니다");
  const [status, setStatus] = useState("");
  const [tool, setTool] = useState<Tool>("look");
  const [ant, setAnt] = useState<AntInfo>();
  const [asking, setAsking] = useState(false);
  /** 불러오기에 실패했을 때 기존 저장본을 덮어쓰지 않도록 막는다. */
  const [locked, setLocked] = useState("");

  useEffect(() => {
    let alive = true;
    readSave()
      .then((raw) => {
        if (!alive) return;
        setGame(raw === undefined ? Game.create(newSeed()) : fromSave(raw));
        if (raw !== undefined) setStatus("이어서 하기");
      })
      .catch((e) => {
        if (!alive) return;
        setLocked(text(e));
        setGame(Game.create(newSeed()));
      });
    return () => {
      alive = false;
    };
  }, []);

  const save = useCallback(async () => {
    if (!game || locked) return;
    try {
      await writeSave(toSave(game, Date.now()));
      setStatus("저장됨");
    } catch (e) {
      setStatus(`저장 실패: ${text(e)}`);
    }
  }, [game, locked]);

  useEffect(() => {
    if (!game) return;
    let live: GameView | undefined;
    let alive = true;
    GameView.create(host.current!, game).then(
      (v) => {
        if (!alive) return v.destroy();
        live = v;
        v.onEvent = (e) => {
          if (e.type === "refused") return setNote(REFUSED[e.reason]);
          if (e.type === "dug" && e.found) setNote("묻혀 있던 자원을 찾았습니다");
          setVersion((n) => n + 1);
        };
        v.onUpdate = (info) => {
          setAnt(info);
          setRevision(game.colony.revision);
        };
        setView(v);
      },
      (e) => setNote(`화면을 시작하지 못했습니다: ${text(e)}`),
    );
    return () => {
      alive = false;
      live?.destroy();
      setView(undefined);
      setAnt(undefined);
      setTool("look");
    };
  }, [game]);

  // 군체는 쉬지 않고 바뀌므로 일정한 간격으로, 그리고 화면을 벗어날 때 저장한다.
  useEffect(() => {
    void save();
    const timer = setInterval(save, SAVE_EVERY);
    return () => clearInterval(timer);
  }, [save]);
  useEffect(() => {
    const onHide = () => document.hidden && void save();
    document.addEventListener("visibilitychange", onHide);
    return () => document.removeEventListener("visibilitychange", onHide);
  }, [save]);

  const colony = game?.colony;
  const grid = game?.world.grid;
  const explored = grid ? (grid.explored.reduce((a, b) => a + b, 0) / grid.explored.length) * 100 : 0;
  const restart = () => {
    setAsking(false);
    setLocked("");
    setStatus("");
    setNote("새 땅입니다. 일꾼들이 지표로 나갈 입구를 뚫습니다");
    setGame(Game.create(newSeed()));
  };

  return (
    <main>
      <div className="stage" ref={host} />
      <header>
        <b>개미 {colony?.ants.count ?? "–"}</b>
        <span>
          먹이 {colony?.stock.food ?? "–"}/{colony?.options.foodCapacity ?? "–"}
        </span>
        <span>흙 {colony?.soil ?? "–"}</span>
        {!!colony?.stock.special && <span>특수 자원 {colony.stock.special}</span>}
        <span className="explored">탐험 {explored.toFixed(1)}%</span>
        <span role="status">{locked ? "저장 꺼짐" : status}</span>
        <button className="end" onClick={() => setAsking(true)}>
          새 땅
        </button>
      </header>
      {view && game && <Minimap world={game.world} view={view} version={version} />}
      {ant && (
        <AntPanel
          ant={ant}
          onClose={() => {
            view?.deselect();
            setAnt(undefined);
          }}
        />
      )}
      <nav>
        <div className="group" role="group" aria-label="도구">
          {TOOLS.map(([t, name, hint]) => (
            <button
              key={t}
              disabled={!view}
              aria-pressed={t === tool}
              onClick={() => {
                setTool(t);
                view?.setTool(t);
                setNote(hint);
              }}
            >
              {name}
            </button>
          ))}
        </div>
      </nav>
      {note && !asking && <p className="hint low">{note}</p>}
      {(asking || locked) && (
        <section className="report" role="alertdialog" aria-label="새 땅">
          <h1>{locked ? "저장한 왕국을 불러오지 못했습니다" : "새 땅에서 시작할까요?"}</h1>
          <p>
            {locked
              ? `${locked} 기존 저장본은 그대로 두었습니다. 새 땅에서 시작하면 지워집니다.`
              : `지금 땅(번호 ${game?.world.seed})과 군체는 지워지고 되돌릴 수 없습니다.`}
          </p>
          <div className="row">
            <button className="go" onClick={restart}>
              새 땅에서 시작
            </button>
            {locked ? (
              <button onClick={() => location.reload()}>다시 불러오기</button>
            ) : (
              <button onClick={() => setAsking(false)}>취소</button>
            )}
          </div>
        </section>
      )}
    </main>
  );
}
