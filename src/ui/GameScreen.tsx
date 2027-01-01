import { useCallback, useEffect, useRef, useState } from "react";
import { GameView, type Ghost, type Selected, type Tool } from "../app/gameView";
import { BUILD, type BuildKind, TIME } from "../config/build";
import { ROOM_NAMES } from "../config/names";
import { POLICIES } from "../config/policy";
import { SPECIES } from "../config/species";
import { decodeSave, encodeSave } from "../save/file";
import { fromSave, toSave } from "../save/format";
import { loadGame } from "../save/load";
import { catchUp, join, offlineTicks, type Report } from "../save/offline";
import { claim } from "../save/claim";
import { clearSaves, writeSave } from "../save/store";
import { type Command, Game } from "../sim/game";
import { AntPanel } from "./AntPanel";
import { sound } from "../app/sound";
import { GoalCard, SpringCard } from "./GoalCard";
import { Icon, type IconName } from "./Icon";
import { Minimap } from "./Minimap";
import { RoomPanel } from "./RoomPanel";
import { ImportButton, PolicySheet, Sheet, StartScreen, StorySheet } from "./Sheets";
import { type Entry, goalsAt } from "../sim/story";
import { clockText, errorText, goalText, PROBLEMS, rank, tell } from "./words";

const SAVE_EVERY = 5000;
const HINTS: Record<Tool, string> = {
  look: "개미나 방을 누르면 자세히 볼 수 있습니다",
  dig: "파낼 곳을 누르거나 끌어 칠하세요. 이동은 두 손가락",
  erase: "표시한 곳을 문질러 지우세요. 이동은 두 손가락",
  build: "방을 지을 곳을 누르세요",
};
const TOOLS: [Tool, string, string, IconName][] = [
  ["look", "보기", "보기", "look"],
  ["dig", "굴 파기", "파기", "dig"],
  ["erase", "지우기", "지우기", "erase"],
  ["build", "방 짓기", "방 짓기", "room"],
];
const SPEEDS = [1, 2, 4, 0];
const KINDS = Object.keys(BUILD.sizes) as BuildKind[];
/** 다른 페이지 안에 들어 있으면 파일 내려받기가 막히므로 단추를 숨긴다. */
const canDownload = window.self === window.top;
/** 멈춰 둔 채 앱이 닫혀도 다시 열 때 멈춘 상태로 이어 간다. */
const PAUSED = "ant-kingdom-paused";
const wasPaused = () => {
  try {
    return localStorage.getItem(PAUSED) === "yes";
  } catch {
    return false;
  }
};
const rememberPause = (paused: boolean) => {
  try {
    if (paused) localStorage.setItem(PAUSED, "yes");
    else localStorage.removeItem(PAUSED);
  } catch {
    // 저장할 수 없으면 이번에만 적용된다
  }
};
const newSeed = () => crypto.getRandomValues(new Uint32Array(1))[0]!;

type Phase =
  | { at: "loading" }
  | { at: "start" }
  | { at: "away"; share: number }
  | { at: "play" }
  /** 다른 탭에서 열려 있다. 두 탭이 서로의 저장본을 덮어쓰지 않게 한쪽만 진행한다. */
  | { at: "elsewhere" }
  /** 저장본을 읽지 못했다. 덮어쓰지 않도록 게임을 시작하지 않는다. */
  | { at: "broken"; reason: string };

export function GameScreen() {
  const host = useRef<HTMLDivElement>(null);
  const [phase, setPhase] = useState<Phase>({ at: "loading" });
  const [game, setGame] = useState<Game>();
  const [view, setView] = useState<GameView>();
  /** 밝혀지거나 파인 땅이 바뀐 횟수 */
  const [version, setVersion] = useState(0);
  /** 0.25초마다 올려 상태 표시를 다시 그린다. */
  const [, setBeat] = useState(0);
  const [note, setNote] = useState("");
  /** 아직 보여 주지 않은 소식. 앞의 소식을 덮어쓰지 않고 차례로 보여 준다. */
  const news = useRef<{ text: string; rank: number }[]>([]);
  const shown = useRef({ text: "", at: 0 });
  const [waiting, setWaiting] = useState(0);
  const post = useCallback((text: string, rank: number) => {
    const list = news.current;
    if (text === shown.current.text || list.some((n) => n.text === text)) return;
    list.push({ text, rank });
    list.sort((a, b) => b.rank - a.rank);
    list.length = Math.min(list.length, 6);
    setWaiting((n) => n + 1);
  }, []);
  /** 막 지나온 겨울의 결과 */
  const [spring, setSpring] = useState<Extract<Entry, { kind: "thaw" }>>();
  const [status, setStatus] = useState("");
  const [tool, setTool] = useState<Tool>("look");
  const [kind, setKind] = useState<BuildKind>("storage");
  const [speed, setSpeed] = useState(() => (wasPaused() ? 0 : 1));
  const [selected, setSelected] = useState<Selected>();
  const [ghost, setGhost] = useState<Ghost>();
  const [sheet, setSheet] = useState<"policy" | "settings" | "restart" | "story" | "import">();
  const [report, setReport] = useState<Report>();
  const skip = useRef(false);
  /** 화면을 다시 만들어도 이어지는 배속 */
  const speedNow = useRef(speed);
  /** 왕국을 맡을 때와 빼앗길 때마다 오른다. 기다리는 사이 값이 달라졌으면 그 일은 그만둔다. */
  const turn = useRef(0);
  const owner = useRef(false);

  const begin = useCallback((g: Game, words: string) => {
    setGame(g);
    setNote(words);
    setSheet(undefined);
    setPhase({ at: "play" });
  }, []);
  /** 자리를 비운 만큼 따라잡은 뒤 시작한다. */
  const resume = useCallback(
    async (g: Game, awayMs: number, words: string) => {
      const mine = turn.current;
      const stale = () => turn.current !== mine;
      let total: Report | undefined;
      let ticks = offlineTicks(awayMs);
      if (ticks > 0) {
        skip.current = false;
        setGame(undefined);
      }
      while (ticks > 0) {
        setPhase({ at: "away", share: 0 });
        const since = Date.now();
        const part = await catchUp(g, ticks, (share) => !stale() && setPhase({ at: "away", share }), () => skip.current || stale());
        if (stale()) return;
        total = total ? join(total, part) : part;
        // 따라잡는 도중에 또 자리를 비웠으면 그 시간도 따라잡는다.
        ticks = skip.current ? 0 : offlineTicks(Date.now() - since);
      }
      if (total) setReport(total);
      begin(g, words);
    },
    [begin],
  );

  const enter = useCallback(
    async (steal: boolean) => {
      const mine = await claim(steal, () => {
        owner.current = false;
        turn.current++;
        setSheet(undefined);
        setReport(undefined);
        setGame(undefined);
        setPhase({ at: "elsewhere" });
      });
      if (!mine) return setPhase({ at: "elsewhere" });
      owner.current = true;
      const now = ++turn.current;
      // 그사이 다른 탭에서 멈추거나 다시 돌렸을 수 있다.
      if (wasPaused() !== (speedNow.current === 0)) {
        speedNow.current = wasPaused() ? 0 : 1;
        setSpeed(speedNow.current);
      }
      await loadGame().then(
      (found) => {
        if (turn.current !== now) return;
        if (!found) return setPhase({ at: "start" });
        void resume(found.game, speedNow.current ? Date.now() - found.savedAt : 0, found.recovered ? "최신 저장본을 읽지 못해 조금 전 저장본으로 이어 합니다" : "");
      },
      (e) => turn.current === now && setPhase({ at: "broken", reason: errorText(e) }),
      );
    },
    [resume],
  );
  useEffect(() => {
    void enter(false);
  }, [enter]);

  const save = useCallback(async () => {
    if (!game || !owner.current) return;
    try {
      await writeSave(toSave(game, Date.now()));
      setStatus("저장됨");
    } catch (e) {
      setStatus(`저장 실패: ${errorText(e)}`);
    }
  }, [game]);
  // 군체는 쉬지 않고 바뀌므로 일정한 간격으로 저장한다.
  useEffect(() => {
    void save();
    // 가려진 동안에는 시뮬레이션이 멈춘다. 그때 저장하면 비운 시간이 사라지므로 건너뛴다.
    const timer = setInterval(() => !document.hidden && void save(), SAVE_EVERY);
    return () => clearInterval(timer);
  }, [save]);
  // 화면을 벗어날 때 저장하고, 오래 비웠다 돌아오면 그동안을 따라잡는다.
  useEffect(() => {
    if (!game) return;
    // 가려진 채로 시작했으면 그때부터 자리를 비운 것이다.
    let left = document.hidden ? Date.now() : 0;
    const onChange = () => {
      if (document.hidden) {
        left = Date.now();
        void save();
      } else if (left && speedNow.current > 0 && offlineTicks(Date.now() - left) > 0) void resume(game, Date.now() - left, "");
    };
    document.addEventListener("visibilitychange", onChange);
    return () => document.removeEventListener("visibilitychange", onChange);
  }, [game, save, resume]);

  useEffect(() => {
    if (!game) return;
    let live: GameView | undefined;
    let alive = true;
    let finds = 0;
    let findTimer: ReturnType<typeof setTimeout> | undefined;
    GameView.create(host.current!, game).then(
      (v) => {
        if (!alive) return v.destroy();
        live = v;
        v.onEvent = (e) => {
          const said = tell(e);
          if (said) sound.play(said.cue);
          // 누른 것에 대한 답은 바로, 왕국의 소식은 차례로 보여 준다.
          if (said?.text && e.type === "refused") setNote(said.text);
          else if (said?.text) post(said.text, rank(e));
          if (e.type === "season") setSpring(e.phase === "thaw" ? game.colony.journal.findLast((x) => x.kind === "thaw") : undefined);
          if (e.type === "dug" && e.found) {
            // 잇달아 나오는 발견은 모아서 한 번에 알린다.
            finds++;
            clearTimeout(findTimer);
            findTimer = setTimeout(() => {
              post(`묻혀 있던 특수 자원을 ${finds}개 찾았습니다`, 1);
              finds = 0;
            }, 1500);
          }
          if (e.type === "dug" || e.type === "revealed") setVersion((n) => n + 1);
        };
        v.onUpdate = (what, plan) => {
          setSelected(what);
          setGhost(plan);
          setBeat((n) => n + 1);
        };
        v.setSpeed(speedNow.current);
        setView(v);
      },
      (e) => setNote(`화면을 시작하지 못했습니다: ${errorText(e)}`),
    );
    return () => {
      alive = false;
      clearTimeout(findTimer);
      news.current = [];
      setSpring(undefined);
      live?.destroy();
      setView(undefined);
      setSelected(undefined);
      setGhost(undefined);
      setTool("look");
    };
  }, [game, post]);

  // 안내는 읽을 만큼만 보여 준다. 짓는 동안의 안내는 남겨 둔다.
  useEffect(() => {
    if (shown.current.text !== note) shown.current = { text: note, at: performance.now() };
    if ((!note && !news.current.length) || tool === "build") return;
    const stay = !note ? 0 : news.current.length ? 2500 : 7000;
    const timer = setTimeout(() => setNote(news.current.shift()?.text ?? ""), Math.max(0, shown.current.at + stay - performance.now()));
    return () => clearTimeout(timer);
  }, [note, tool, waiting]);
  useEffect(() => {
    if (!spring) return;
    const timer = setTimeout(() => setSpring(undefined), 15_000);
    return () => clearTimeout(timer);
  }, [spring]);

  const send = (c: Command) => {
    game?.send(c);
    // 고른 것이 받아들여졌음을 바로 알린다.
    if (c.type === "policy") setNote(`${POLICIES[c.policy].name}: ${POLICIES[c.policy].about}`);
    if (c.type === "expand") setNote("넓히기를 시작합니다");
    if (c.type === "cancel") setNote("공사를 그만두었습니다");
  };
  const pickTool = (t: Tool, k = kind) => {
    setTool(t);
    setKind(k);
    setNote(HINTS[t]);
    view?.setTool(t, k);
  };
  const pickSpeed = (n: number) => {
    setSpeed(n);
    speedNow.current = n;
    rememberPause(n === 0);
    view?.setSpeed(n);
  };
  const close = () => {
    view?.deselect();
    setSelected(undefined);
  };
  const start = async (species: string) => {
    void navigator.storage?.persist?.(); // 브라우저가 저장본을 함부로 지우지 않게 부탁한다
    const mine = turn.current;
    await clearSaves().catch(() => {});
    if (turn.current !== mine) return;
    setReport(undefined);
    pickSpeed(1);
    begin(Game.create(newSeed(), species), "여왕이 첫 알을 낳습니다. 잠시 지켜보세요");
  };
  const restart = () => {
    setSheet(undefined);
    setGame(undefined);
    setStatus("");
    setPhase({ at: "start" });
  };
  const incoming = useRef<Game>(undefined);
  const importFile = async (file: File) => {
    const mine = turn.current;
    try {
      const g = fromSave(decodeSave(await file.text()));
      if (turn.current !== mine) return;
      if (game) {
        // 지금 왕국을 덮어쓰게 되므로 먼저 묻는다.
        incoming.current = g;
        setSheet("import");
        return;
      }
      setReport(undefined);
      begin(g, "저장 파일의 왕국을 불러왔습니다");
    } catch (e) {
      setNote(errorText(e));
      setSheet(undefined);
    }
  };
  const exportFile = () => {
    const url = URL.createObjectURL(new Blob([encodeSave(toSave(game!, Date.now()))], { type: "application/json" }));
    const a = Object.assign(document.createElement("a"), { href: url, download: `개미왕국-${clockText(game!.tick).split(" ")[0]}.json` });
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 10_000);
  };

  const colony = game?.colony;
  const grid = game?.world.grid;
  const explored = grid ? (grid.explored.reduce((a, b) => a + b, 0) / grid.explored.length) * 100 : 0;

  const extras = colony && (
    <>
      <Chip icon="crown" label="여왕" value={`${Math.round(colony.queen.health * 100)}%`} quiet={colony.queen.health > 0.995} warn={colony.queen.health < 0.6} />
      <Chip icon="egg" label="새끼" value={colony.brood.length} />
      <Chip icon="soil" label="흙" value={colony.soil} />
      <Chip icon="gem" label="특수 자원" value={colony.stock.special} />
      <Chip icon="map" label="탐험" value={`${explored.toFixed(1)}%`} wide />
    </>
  );

  return (
    <main
      onPointerUp={() => sound.wake()}
      onClick={(e) => {
        sound.wake();
        if ((e.target as Element).closest("button")) sound.play("tap");
      }}
    >
      <div className={phase.at === "play" ? "stage" : "stage cover"} ref={host} />
      <header>
        {colony && (
          <>
            <Chip icon={daylight(game.tick) ? "sun" : "moon"} label="시각" value={clockText(game.tick)} strong />
            <Chip icon="ant" label="개미" value={`${colony.ants.count}/${colony.rooms.housing}`} warn={colony.ants.count >= colony.rooms.housing} />
            <Chip icon="leaf" label="먹이" value={`${colony.stock.food}/${colony.foodCapacity}`} warn={colony.ants.count > 8 && colony.stock.food < colony.ants.count * 0.15} />
            <span className="inline">{extras}</span>
            <span className="end">
              <span className="sr" role="status">
                {status}
              </span>
              {status.startsWith("저장 실패") && <span className="warn">{status}</span>}
              <button className="speed" disabled={!view} aria-label="배속 바꾸기" onClick={() => pickSpeed(SPEEDS[(SPEEDS.indexOf(speed) + 1) % SPEEDS.length]!)}>
                {speed ? `${speed}x` : <Icon name="pause" size={18} />}
              </button>
              <button className="round" disabled={!view} aria-label="설정" onClick={() => setSheet("settings")}>
                <Icon name="gear" size={20} />
              </button>
            </span>
          </>
        )}
      </header>

      {colony && <div className="extras">{extras}</div>}
      {view && game && <Minimap game={game} view={view} version={version} />}
      {selected && "ant" in selected && <AntPanel key={selected.ant.id} ant={selected.ant} send={send} onClose={close} />}
      {selected && "room" in selected && <RoomPanel room={selected.room} send={send} onClose={close} />}

      {colony && <GoalCard colony={colony} onStory={() => setSheet("story")} onPolicy={() => setSheet("policy")} />}

      <div className="bottom">
        {spring && <SpringCard entry={spring} onClose={() => setSpring(undefined)} />}
        {note && !ghost && <p className="hint">{note}</p>}
        {tool === "build" && ghost && (
          <div className="bar">
            <span>{ghost.problem ? PROBLEMS[ghost.problem] : `${ROOM_NAMES[ghost.kind]} · 흙 ${ghost.cost.soil}`}</span>
            <button className="go" disabled={ghost.problem !== undefined} onClick={() => view?.confirmBuild()}>
              여기에 짓기
            </button>
            <button onClick={() => view?.clearSpot()}>취소</button>
          </div>
        )}
        {tool === "build" && !ghost && (
          <div className="group kinds" role="group" aria-label="지을 방">
            {KINDS.map((k) => (
              <button key={k} aria-pressed={k === kind} onClick={() => pickTool("build", k)}>
                <Icon name={k} size={18} />
                {ROOM_NAMES[k]}
              </button>
            ))}
          </div>
        )}
      </div>

      {game && (
        <nav>
          <div className="tabs" role="group" aria-label="도구">
            {TOOLS.map(([t, name, short, icon]) => (
              <button key={t} disabled={!view} aria-label={name} aria-pressed={t === tool} onClick={() => pickTool(t)}>
                <Icon name={icon} />
                <span>{short}</span>
              </button>
            ))}
            <button
              disabled={!view}
              aria-label={colony && colony.policy !== "balanced" ? `운영: ${POLICIES[colony.policy].name}` : "운영"}
              className={colony && colony.policy !== "balanced" ? "marked" : undefined}
              onClick={() => setSheet("policy")}
            >
              <Icon name="rule" />
              <span>운영</span>
            </button>
          </div>
          <div className="group speeds" role="group" aria-label="배속">
            {[0, 1, 2, 4].map((n) => (
              <button key={n} disabled={!view} aria-pressed={n === speed} aria-label={n ? `${n}배속` : "일시정지"} onClick={() => pickSpeed(n)}>
                {n ? `${n}x` : <Icon name="pause" size={18} />}
              </button>
            ))}
          </div>
        </nav>
      )}

      {phase.at === "start" && <StartScreen onStart={start} onImport={importFile} />}
      {phase.at === "away" && (
        <Sheet title="자리를 비운 동안의 왕국을 따라잡는 중">
          <progress value={phase.share} aria-label="진행률" />
          <p>비운 시간의 {TIME.offline.rate * 100}%만큼 왕국의 시간이 흐릅니다.</p>
          <button
            onClick={() => {
              skip.current = true;
            }}
          >
            여기까지만 하고 시작
          </button>
        </Sheet>
      )}
      {phase.at === "elsewhere" && (
        <Sheet title="다른 탭에서 진행 중입니다">
          <p>한 왕국을 두 곳에서 열면 진행이 서로 덮어써질 수 있어 한 곳에서만 이어 합니다.</p>
          <div className="row">
            <button className="go" onClick={() => void enter(true)}>
              여기서 이어 하기
            </button>
          </div>
        </Sheet>
      )}
      {phase.at === "broken" && (
        <Sheet title="저장한 왕국을 불러오지 못했습니다">
          <p>{phase.reason} 저장본은 그대로 두었습니다. 새로 시작하면 지워집니다.</p>
          <div className="row">
            <button onClick={() => location.reload()}>다시 불러오기</button>
            <button onClick={restart}>새로 시작</button>
          </div>
        </Sheet>
      )}
      {phase.at === "play" && report && (
        <Sheet title="자리를 비운 동안" onClose={() => setReport(undefined)}>
          <p>왕국의 시간으로 {Math.round(report.minutes)}분이 흘렀습니다.</p>
          <ul>
            <li>
              개미 {signed(report.ants)}마리 (태어남 {report.born}, 떠남 {report.lost})
            </li>
            <li>먹이 {signed(report.food)}</li>
            {report.rooms > 0 && <li>새로 완성한 방 {report.rooms}개</li>}
          </ul>
          {colony && <p>다음 목표: {goalText(goalsAt(colony.goals).growth ?? goalsAt(colony.goals).winter)}</p>}
          <button className="go" onClick={() => setReport(undefined)}>
            확인
          </button>
        </Sheet>
      )}
      {sheet === "policy" && colony && <PolicySheet colony={colony} onPick={(policy) => send({ type: "policy", policy })} onClose={() => setSheet(undefined)} />}
      {sheet === "story" && colony && (
        <StorySheet
          colony={colony}
          onFollow={(id) => {
            setSheet(undefined);
            setTool("look");
            view?.follow(id);
          }}
          onClose={() => setSheet(undefined)}
        />
      )}
      {sheet === "settings" && game && (
        <Sheet title="설정" onClose={() => setSheet(undefined)}>
          <p>
            종족 {SPECIES.find((s) => s.id === game.world.species)?.name ?? "알 수 없음"} · 땅 번호 {game.world.seed}
          </p>
          <div className="row">
            <button
              aria-pressed={sound.enabled}
              onClick={() => {
                sound.enabled = !sound.enabled;
                sound.wake();
                setBeat((n) => n + 1);
              }}
            >
              소리 {sound.enabled ? "켜짐" : "꺼짐"}
            </button>
            {canDownload && <button onClick={exportFile}>저장 파일 내보내기</button>}
            <ImportButton onImport={importFile} />
            <button onClick={() => setSheet("restart")}>새 왕국</button>
          </div>
        </Sheet>
      )}
      {sheet === "import" && game && incoming.current && (
        <Sheet title="이 왕국을 불러올까요?" onClose={() => setSheet(undefined)}>
          <p>
            {clockText(incoming.current.tick)}, 개미 {incoming.current.colony.ants.count}마리의 왕국입니다. 지금 왕국은 지워지고 되돌릴 수 없습니다.
          </p>
          <div className="row">
            <button
              className="go"
              onClick={() => {
                setReport(undefined);
                begin(incoming.current!, "저장 파일의 왕국을 불러왔습니다");
              }}
            >
              불러오기
            </button>
            <button onClick={() => setSheet(undefined)}>취소</button>
          </div>
        </Sheet>
      )}
      {sheet === "restart" && game && (
        <Sheet title="새 왕국을 시작할까요?" onClose={() => setSheet(undefined)}>
          <p>지금 왕국은 지워지고 되돌릴 수 없습니다.</p>
          <div className="row">
            <button className="go" onClick={restart}>
              새로 시작
            </button>
            <button onClick={() => setSheet(undefined)}>취소</button>
          </div>
        </Sheet>
      )}
    </main>
  );
}

/** 해가 떠 있는 시각인지 */
const daylight = (tick: number) => {
  const t = (tick / TIME.day + TIME.dawn) % 1;
  return t > 0.24 && t < 0.79;
};

function Chip({ icon, label, value, strong, warn, wide, quiet }: { icon: IconName; label: string; value: string | number; strong?: boolean; warn?: boolean; wide?: boolean; quiet?: boolean }) {
  return (
    <span className={`chip ${strong ? "strong" : ""} ${warn ? "alert" : ""} ${wide ? "wide" : ""} ${quiet ? "quiet" : ""}`} title={label} data-chip={label}>
      <Icon name={icon} size={16} />
      <span className="sr">{label} </span>
      {value}
    </span>
  );
}

const signed = (n: number) => (n > 0 ? `+${n}` : String(n));
