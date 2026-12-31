import { useEffect, useRef, useState } from "react";
import { type BenchRow, Lab, type Live } from "../app/lab";
import type { AntMode } from "../render/ants";

const COUNTS = [100, 500, 1000, 2000];
const STAGES: [number, string][] = [
  [0, "창설"],
  [3, "초기"],
  [7, "중기"],
  [12, "후기"],
];
const MODES: [AntMode, string][] = [
  ["sheet", "시트"],
  ["parts", "파츠"],
];
const modeName = (m: AntMode) => MODES.find(([k]) => k === m)![1];

export function LabScreen() {
  const host = useRef<HTMLDivElement>(null);
  const lab = useRef<Lab>(null);
  const [live, setLive] = useState<Live>();
  const [stage, setStage] = useState(12);
  const [count, setCount] = useState(100);
  const [mode, setMode] = useState<AntMode>("sheet");
  const [speed, setSpeed] = useState(1);
  const [progress, setProgress] = useState("");
  const [rows, setRows] = useState<BenchRow[]>();
  const [message, setMessage] = useState("흙을 누르면 굴을 팝니다. 끌어서 이동, 두 손가락으로 확대");

  useEffect(() => {
    let alive = true;
    Lab.create(host.current!, stage).then(
      (l) => {
        if (!alive) return l.destroy();
        lab.current = l;
        l.onStats = setLive;
        setCount(100);
        setMode("sheet");
        setSpeed(1);
      },
      (e) => setMessage(`화면을 시작하지 못했습니다: ${e instanceof Error ? e.message : e}`),
    );
    return () => {
      alive = false;
      lab.current?.destroy();
      lab.current = null;
      setLive(undefined);
    };
  }, [stage]);

  const busy = progress !== "";
  const ready = live !== undefined;
  const choose = (n: number, m: AntMode) => {
    setCount(n);
    setMode(m);
    lab.current?.setAnts(n, m);
  };
  const run = async () => {
    setRows(undefined);
    setMessage("");
    try {
      setRows(await lab.current!.bench(setProgress));
    } catch (e) {
      setMessage(e instanceof Error ? e.message : String(e));
    }
    setProgress("");
  };

  return (
    <main>
      <div className="stage" ref={host} />
      <header>
        <b>개미 {live?.count ?? "–"}</b>
        <span>{live ? live.fps.toFixed(0) : "–"} fps</span>
        <span>계산 {live ? live.tickMs.toFixed(2) : "–"} ms/틱</span>
        <span>그리기 {live ? live.drawMs.toFixed(1) : "–"} ms</span>
        {!!live?.patchMs && <span>굴 갱신 {live.patchMs.toFixed(0)} ms</span>}
        {!!live?.dropped && <span className="warn">밀린 틱 {live.dropped}</span>}
      </header>

      {message && !rows && <p className="hint">{message}</p>}
      {busy && <p className="hint">{progress} · 약 45초 동안 화면을 켜 두세요</p>}
      {rows && <Report rows={rows} lab={lab.current!} onClose={() => setRows(undefined)} />}

      <nav>
        <Group label="굴의 성장 단계">
          {STAGES.map(([n, name]) => (
            <button key={n} disabled={!ready || busy} aria-pressed={n === stage} onClick={() => setStage(n)}>
              {name}
            </button>
          ))}
        </Group>
        <Group label="개미 수">
          {COUNTS.map((n) => (
            <button key={n} disabled={!ready || busy} aria-pressed={n === count} onClick={() => choose(n, mode)}>
              {n.toLocaleString()}
            </button>
          ))}
        </Group>
        <Group label="그리기 방식">
          {MODES.map(([m, name]) => (
            <button key={m} disabled={!ready || busy} aria-pressed={m === mode} onClick={() => choose(count, m)}>
              {name}
            </button>
          ))}
        </Group>
        <Group label="배속">
          {[0, 1, 2, 4].map((s) => (
            <button
              key={s}
              disabled={!ready || busy}
              aria-pressed={s === speed}
              onClick={() => {
                setSpeed(s);
                lab.current?.setSpeed(s);
              }}
            >
              {s ? `${s}x` : "정지"}
            </button>
          ))}
        </Group>
        <button className="go" disabled={!ready || busy} onClick={run}>
          성능 측정
        </button>
      </nav>
    </main>
  );
}

function Group({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="group" role="group" aria-label={label}>
      {children}
    </div>
  );
}

function Report({ rows, lab, onClose }: { rows: BenchRow[]; lab: Lab; onClose: () => void }) {
  const [copied, setCopied] = useState("");
  const device = [
    navigator.userAgent,
    `GPU: ${lab.renderer}`,
    `화면: ${innerWidth}x${innerHeight} @${devicePixelRatio} (그리기 배율 ${lab.resolution})`,
    `지형 생성: ${lab.buildMs.toFixed(0)} ms`,
  ].join("\n");
  const text = [
    "개미 왕국 M0 측정 결과",
    device,
    "개미\t방식\t배속\tfps\t느린 5%(ms)\t계산(ms/틱)\t그리기(ms)\t밀린 틱",
    ...rows.map((r) =>
      [r.count, modeName(r.mode), `${r.speed}x`, r.fps.toFixed(1), r.p95Ms.toFixed(1), r.tickMs.toFixed(2), r.drawMs.toFixed(2), r.dropped].join("\t"),
    ),
  ].join("\n");
  return (
    <section className="report" aria-label="측정 결과">
      <h1>측정 결과</h1>
      <table>
        <thead>
          <tr>
            <th>개미</th>
            <th>방식</th>
            <th>fps</th>
            <th>느린 5%</th>
            <th>계산</th>
            <th>그리기</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((r) => (
            <tr key={`${r.count}${r.mode}${r.speed}`}>
              <td>{r.count.toLocaleString()}</td>
              <td>
                {modeName(r.mode)}
                {r.speed > 1 && ` ${r.speed}x`}
              </td>
              <td>{r.fps.toFixed(0)}</td>
              <td>{r.p95Ms.toFixed(0)}</td>
              <td>{r.tickMs.toFixed(2)}</td>
              <td>{r.drawMs.toFixed(1)}</td>
            </tr>
          ))}
        </tbody>
      </table>
      <p>느린 5%·그리기는 프레임당 ms, 계산은 틱당 ms입니다.</p>
      <div className="row">
        <button
          className="go"
          onClick={() =>
            navigator.clipboard.writeText(text).then(
              () => setCopied("복사했습니다. 대화에 붙여넣어 주세요."),
              () => setCopied("복사가 막혔습니다. 아래 글을 직접 선택해 복사하세요."),
            )
          }
        >
          결과 복사
        </button>
        <button onClick={onClose}>닫기</button>
      </div>
      {copied && <p role="status">{copied}</p>}
      <textarea readOnly value={text} aria-label="측정 결과 원문" />
    </section>
  );
}
