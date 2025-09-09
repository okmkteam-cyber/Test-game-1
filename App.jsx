
import React, { useEffect, useMemo, useRef, useState } from "react";
import { supabase } from "./lib/supabase";

const range = (n) => Array.from({ length: n }, (_, i) => i);
function shuffleInPlace(arr) {
  for (let i = arr.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [arr[i], arr[j]] = [arr[j], arr[i]];
  }
  return arr;
}

const DIRS = [
  [-1, 0],
  [0, 1],
  [1, 0],
  [0, -1],
];

function findPath(board, a, b) {
  const rows = board.length;
  const cols = board[0].length;
  const inBounds = (r, c) => r >= 0 && r < rows && c >= 0 && c < cols;
  const isEmptyOrTarget = (r, c) => {
    if (!inBounds(r, c)) return false;
    if (r === b.r && c === b.c) return true;
    return board[r][c] === null;
  };

  const INF = 99;
  const best = Array.from({ length: rows }, () =>
    Array.from({ length: cols }, () => Array(4).fill({ turns: INF, node: -1 }))
  );
  const nodes = [];
  const q = [];
  for (let d = 0; d < 4; d++) {
    const node = { r: a.r, c: a.c, d, turns: 0, parent: -1 };
    const idx = nodes.push(node) - 1;
    best[a.r][a.c][d] = { turns: 0, node: idx };
    q.push(idx);
  }
  let targetNode = -1;
  while (q.length) {
    const idx = q.shift();
    const cur = nodes[idx];
    const nr = cur.r + DIRS[cur.d][0];
    const nc = cur.c + DIRS[cur.d][1];
    if (inBounds(nr, nc) && isEmptyOrTarget(nr, nc)) {
      if (best[nr][nc][cur.d].turns > cur.turns) {
        const nnode = { r: nr, c: nc, d: cur.d, turns: cur.turns, parent: idx };
        const nidx = nodes.push(nnode) - 1;
        best[nr][nc][cur.d] = { turns: cur.turns, node: nidx };
        q.push(nidx);
      }
    }
    if (cur.turns < 2) {
      for (let nd = 0; nd < 4; nd++) {
        if (nd === cur.d) continue;
        const nturns = cur.turns + 1;
        if (best[cur.r][cur.c][nd].turns > nturns) {
          const nnode = { r: cur.r, c: cur.c, d: nd, turns: nturns, parent: idx };
          const nidx = nodes.push(nnode) - 1;
          best[cur.r][cur.c][nd] = { turns: nturns, node: nidx };
          q.push(nidx);
        }
      }
    }
    for (let d = 0; d < 4; d++) {
      const st = best[b.r][b.c][d];
      if (st.turns <= 2) {
        targetNode = st.node; q.length = 0; break;
      }
    }
  }
  if (targetNode === -1) return null;
  const cells = [];
  let cur = nodes[targetNode];
  const seen = new Set();
  while (cur) {
    const key = cur.r + "," + cur.c + "," + cur.d + "," + cur.turns + "," + cur.parent;
    if (seen.has(key)) break;
    seen.add(key);
    cells.push({ r: cur.r, c: cur.c });
    cur = cur.parent >= 0 ? nodes[cur.parent] : null;
  }
  cells.push({ r: a.r, c: a.c });
  cells.reverse();
  const corners = [];
  for (let i = 0; i < cells.length; i++) {
    if (i === 0 || i === cells.length - 1) corners.push(cells[i]);
    else {
      const p = cells[i - 1], c = cells[i], n = cells[i + 1];
      const dp = { r: c.r - p.r, c: c.c - p.c };
      const dn = { r: n.r - c.r, c: n.c - c.c };
      if (dp.r !== dn.r || dp.c !== dn.c) corners.push(c);
    }
  }
  return { cells: corners };
}

export default function App() {
  const [difficulty, setDifficulty] = useState(1);
  const BASE_ROWS = 8;
  const INTERIOR_COLS = 12;

  const SYMBOLS = [
    "🍎","🍌","🍉","🍇","🍓","🍊","🍍","🥝",
    "🥑","🍒","🫐","🍑","🥥","🍐","🍋","🥕",
    "🍆","🌽","🍞","🧀","🍪","🍰","🍫","🍩",
    "☕️","🍵","🥨","🥟","🍤","🍣","🍙","🍔",
  ];

  const [board, setBoard] = useState(() => createBoard(BASE_ROWS, INTERIOR_COLS, SYMBOLS, difficulty));
  const [selected, setSelected] = useState(null);
  const [moves, setMoves] = useState(0);
  const [removedPairs, setRemovedPairs] = useState(0);
  const [startTime, setStartTime] = useState(Date.now());
  const [now, setNow] = useState(Date.now());
  const [message, setMessage] = useState("난이도를 선택하고 게임을 시작하세요!");

  const [pathOverlay, setPathOverlay] = useState(null);
  const [shaking, setShaking] = useState([]);
  const [explosions, setExplosions] = useState([]);
  const nextExplosionId = useRef(1);

  const [name, setName] = useState("");
  const [scores, setScores] = useState([]);
  const [submitting, setSubmitting] = useState(false);

  const totalPairs = useMemo(() => countPairs(board), [board]);
  const remainingPairs = totalPairs - removedPairs;

  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(t);
  }, []);
  const elapsedSec = Math.floor((now - startTime) / 1000);

  useEffect(() => {
    if (remainingPairs === 0 && totalPairs > 0) {
      setMessage("클리어! 이름 입력 후 리더보드에 올려보세요 🎉");
    }
  }, [remainingPairs, totalPairs]);

  useEffect(() => {
    const params = new URLSearchParams(location.search);
    const n = params.get("name");
    if (n) setName(n.slice(0,20));
    fetchScores();
  }, []);

  async function fetchScores() {
    if (!supabase) return;
    const { data, error } = await supabase
      .from("scores")
      .select("*")
      .order("score", { ascending: false })
      .limit(50);
    if (!error) setScores(data || []);
  }

  function createBoard(baseRows, cols, symbols, diff = 1) {
    const extraLayers = Math.max(0, Math.min(2, diff - 1));
    const rows = baseRows + extraLayers;
    const active = [];
    for (let r = 0; r < rows; r++) {
      if (r < extraLayers) {
        const offset = extraLayers - r;
        const width = Math.max(2, cols - 2 * offset);
        const start = Math.floor((cols - width) / 2);
        for (let c = start; c < start + width; c++) active.push({ r, c });
      } else {
        for (let c = 0; c < cols; c++) active.push({ r, c });
      }
    }
    if (active.length % 2 === 1) active.pop();
    const pairCount = Math.floor(active.length / 2);
    const picked = [];
    for (let i = 0; i < pairCount; i++) {
      picked.push(symbols[i % symbols.length]);
      picked.push(symbols[i % symbols.length]);
    }
    shuffleInPlace(picked);
    const interior = Array.from({ length: rows }, () => Array.from({ length: cols }, () => null));
    let k = 0;
    for (const pos of active) interior[pos.r][pos.c] = picked[k++];
    const withBorder = Array.from({ length: rows + 2 }, () => Array.from({ length: cols + 2 }, () => null));
    for (let r = 0; r < rows; r++) for (let c = 0; c < cols; c++) withBorder[r + 1][c + 1] = interior[r][c];
    return withBorder;
  }

  function resetBoard(newDifficulty = difficulty) {
    setBoard(createBoard(BASE_ROWS, INTERIOR_COLS, SYMBOLS, newDifficulty));
    setSelected(null);
    setMoves(0);
    setRemovedPairs(0);
    setDifficulty(newDifficulty);
    setMessage(`난이도 ${newDifficulty} 게임 시작! 🍀`);
    setPathOverlay(null);
    setShaking([]);
    setExplosions([]);
    setStartTime(Date.now());
  }

  function interiorSize(board) { return { rows: board.length - 2, cols: board[0].length - 2 }; }
  function keyOf(rc) { return `${rc.r},${rc.c}`; }

  function triggerShake(a, b) {
    const keys = [keyOf(a), keyOf(b)];
    setShaking((prev) => Array.from(new Set([...prev, ...keys])));
    setTimeout(() => setShaking((prev) => prev.filter((k) => !keys.includes(k))), 450);
  }

  function addExplosionAt(rc) {
    const { rows, cols } = interiorSize(board);
    const ci = rc.c - 1, ri = rc.r - 1;
    const id = nextExplosionId.current++;
    setExplosions((prev) => [...prev, { id, x: (ci + 0.5) / cols, y: (ri + 0.5) / rows }]);
    setTimeout(() => setExplosions((prev) => prev.filter((e) => e.id !== id)), 700);
  }

  function handleTileClick(r, c) {
    if (board[r][c] === null || remainingPairs === 0) return;
    if (!selected) { setSelected({ r, c }); return; }
    if (selected.r === r && selected.c === c) { setSelected(null); return; }
    const a = selected; const b = { r, c };
    if (board[a.r][a.c] !== board[b.r][b.c]) {
      setSelected(b); setMoves((m) => m + 1);
      setMessage("같은 모양만 연결할 수 있어요 🙅‍♀️"); triggerShake(a, b); return;
    }
    const res = findPath(board, a, b);
    if (res) {
      const points = pathToInteriorPoints(res.cells, board);
      setPathOverlay({ points }); setTimeout(() => setPathOverlay(null), 420);
      addExplosionAt(a); addExplosionAt(b);
      const next = board.map((row) => row.slice());
      next[a.r][a.c] = null; next[b.r][b.c] = null;
      setBoard(next); setSelected(null); setMoves((m) => m + 1); setRemovedPairs((p) => p + 1);
      setMessage("굿! 연결 성공 ✨");
    } else {
      setSelected(b); setMoves((m) => m + 1);
      setMessage("연결 경로가 없어요. 다른 경로/타일을 시도해보세요."); triggerShake(a, b);
    }
  }

  function countPairs(board) {
    const counts = new Map();
    for (let r = 1; r < board.length - 1; r++) {
      for (let c = 1; c < board[0].length - 1; c++) {
        const v = board[r][c];
        if (v != null) counts.set(v, (counts.get(v) || 0) + 1);
      }
    }
    let pairs = 0; counts.forEach((n) => (pairs += Math.floor(n / 2)));
    return pairs;
  }

  function shuffleRemaining() {
    const tiles = [];
    for (let r = 1; r < board.length - 1; r++) {
      for (let c = 1; c < board[0].length - 1; c++) {
        if (board[r][c] != null) tiles.push(board[r][c]);
      }
    }
    if (tiles.length === 0) return;
    shuffleInPlace(tiles);
    const next = board.map((row) => row.slice());
    let k = 0;
    for (let r = 1; r < board.length - 1; r++) {
      for (let c = 1; c < board[0].length - 1; c++) {
        if (next[r][c] != null) next[r][c] = tiles[k++];
      }
    }
    setBoard(next); setSelected(null); setMessage("남은 타일을 섞었습니다 🔀");
  }

  function findHint() {
    const coordsBySymbol = new Map();
    for (let r = 1; r < board.length - 1; r++) {
      for (let c = 1; c < board[0].length - 1; c++) {
        const v = board[r][c];
        if (v != null) {
          if (!coordsBySymbol.has(v)) coordsBySymbol.set(v, []);
          coordsBySymbol.get(v).push({ r, c });
        }
      }
    }
    for (const [sym, arr] of coordsBySymbol) {
      for (let i = 0; i < arr.length; i++) {
        for (let j = i + 1; j < arr.length; j++) {
          const res = findPath(board, arr[i], arr[j]);
          if (res) return { a: arr[i], b: arr[j], sym };
        }
      }
    }
    return null;
  }

  function hintOrReshuffle() {
    const h = findHint();
    if (!h) { shuffleRemaining(); setMessage("연결 가능한 쌍이 없어 재배치했어요."); return; }
    setSelected(h.a); setMessage(`힌트: ${h.sym} 타일 쌍 중 하나를 선택해보세요 →`);
  }

  function scoreFormula(seconds, moves, difficulty) {
    const base = 100000 - seconds * 50 - moves * 10 + (difficulty - 1) * 5000;
    return Math.max(0, Math.round(base));
  }

  async function submitScore() {
    if (!supabase) { alert("리더보드가 아직 설정되지 않았어요 (.env를 채워주세요)"); return; }
    const seconds = Math.floor((Date.now() - startTime) / 1000);
    const score = scoreFormula(seconds, moves, difficulty);
    const player = (name || "Guest").slice(0, 20);
    setSubmitting(true);
    const { error } = await supabase.from("scores").insert({ name: player, difficulty, moves, seconds, score });
    setSubmitting(false);
    if (error) alert("업로드 실패: " + error.message);
    else { setMessage(`등록 완료! 점수: ${score}`); fetchScores(); }
  }

  const { rows: interiorRows, cols: interiorCols } = interiorSize(board);

  return (
    <div className="min-h-screen w-full bg-slate-50 py-6 px-4 flex flex-col items-center">
      <style>{`
        @keyframes tile-shake { 0%,100%{transform:translateX(0)} 20%{transform:translateX(-3px)} 40%{transform:translateX(3px)} 60%{transform:translateX(-2px)} 80%{transform:translateX(2px)} }
        .shake { animation: tile-shake 0.4s ease-in-out; }
        @keyframes particle-pop { 0%{ transform: translate(0,0) scale(1); opacity:1 } 100%{ transform: translate(var(--dx), var(--dy)) scale(0.7); opacity:0 } }
      `}</style>

      <div className="w-full max-w-6xl">
        <header className="mb-4 flex flex-col md:flex-row md:items-end md:justify-between gap-3">
          <div>
            <h1 className="text-3xl font-extrabold tracking-tight">사천성 (Shisen-sho)</h1>
            <p className="text-slate-600 mt-1">난이도에 따라 상단에 피라미드 층이 추가됩니다.</p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <Stat label="시간" value={formatTime(elapsedSec)} />
            <Stat label="이동" value={moves} />
            <Stat label="남은 쌍" value={remainingPairs} />
            <input
              value={name}
              onChange={(e)=>setName(e.target.value)}
              placeholder="닉네임"
              className="px-2 py-2 bg-white rounded-xl shadow text-sm outline-none"
            />
            <div className="flex items-center gap-1 bg-white rounded-xl shadow px-3 py-2">
              <span className="text-xs text-slate-500">난이도</span>
              {[1,2,3].map((lvl) => (
                <button
                  key={lvl}
                  onClick={() => resetBoard(lvl)}
                  className={`px-3 py-2 rounded-2xl ${difficulty===lvl?"bg-indigo-600 text-white":"bg-slate-200 text-slate-700"} shadow hover:shadow-md transition`}
                >{lvl}</button>
              ))}
            </div>
            <button onClick={() => resetBoard(difficulty)} className="px-3 py-2 rounded-2xl bg-indigo-600 text-white shadow hover:shadow-md transition">다시 시작</button>
            <button onClick={shuffleRemaining} className="px-3 py-2 rounded-2xl bg-slate-800 text-white shadow hover:shadow-md transition">섞기</button>
            <button onClick={hintOrReshuffle} className="px-3 py-2 rounded-2xl bg-amber-500 text-white shadow hover:shadow-md transition">힌트</button>
          </div>
        </header>

      <div className="grid md:grid-cols-3 gap-4">
        <div className="md:col-span-2">
          <p className="mb-3 text-slate-700">{message}</p>

          <div className="bg-white shadow-inner rounded-2xl p-3">
            <div className="relative">
              <BoardOverlay interiorRows={interiorRows} interiorCols={interiorCols} pathPoints={pathOverlay?.points||null} explosions={explosions} />
              <div className="grid gap-1 justify-center"
                   style={{ gridTemplateColumns: `repeat(${interiorCols}, minmax(0, 1fr))` }}>
                {range(interiorRows).map((ri) =>
                  range(interiorCols).map((ci) => {
                    const r = ri + 1, c = ci + 1;
                    const v = board[r][c];
                    const isSel = selected && selected.r === r && selected.c === c;
                    const isShake = shaking.includes(`${r},${c}`);
                    return (
                      <Tile key={`${r}-${c}`} value={v} selected={!!isSel} shaking={isShake} onClick={() => handleTileClick(r, c)} />
                    );
                  })
                )}
              </div>
            </div>
          </div>
        </div>

        <div className="md:col-span-1">
          <div className="bg-white rounded-2xl shadow p-3 h-full">
            <h2 className="font-bold mb-2">리더보드</h2>
            {!supabase && <p className="text-sm text-slate-500 mb-2">.env에 Supabase를 설정하면 전 세계 공개 리더보드가 작동합니다.</p>}
            <button
              onClick={submitScore}
              disabled={remainingPairs>0 || submitting}
              className={`w-full mb-2 px-3 py-2 rounded-xl ${remainingPairs===0 ? "bg-emerald-600 text-white" : "bg-slate-200 text-slate-500"} disabled:opacity-60`}
              title={remainingPairs>0 ? "클리어 후 제출 가능" : "리더보드에 올리기"}
            >{submitting ? "업로드 중..." : "점수 등록"}</button>
            <button onClick={fetchScores} className="w-full mb-2 px-3 py-2 rounded-xl bg-slate-800 text-white">새로고침</button>
            <ul className="max-h-[60vh] overflow-auto space-y-2">
              {scores.map((s) => (
                <li key={s.id} className="flex items-center justify-between text-sm bg-slate-50 rounded-lg p-2">
                  <span className="font-medium">{s.name}</span>
                  <span className="text-slate-600">D{s.difficulty}</span>
                  <span className="tabular-nums">{s.score.toLocaleString()}점</span>
                </li>
              ))}
            </ul>
          </div>
        </div>
      </div>

      <footer className="mt-4 text-sm text-slate-500">
        규칙: 같은 타일 2개를 선택해 연결합니다. 경로 중간에 다른 타일이 있으면 통과할 수 없고, 직선은 최대 3개(굽기 2번)까지만 허용됩니다. 바깥 테두리를 통한 경로도 허용됩니다.
      </footer>
      </div>
    </div>
  );
}

function Stat({ label, value }) {
  return (
    <div className="px-3 py-2 bg-white rounded-xl shadow text-center min-w-[80px]">
      <div className="text-xs text-slate-500">{label}</div>
      <div className="text-lg font-bold">{value}</div>
    </div>
  );
}

function Tile({ value, selected, shaking, onClick }) {
  const base = "aspect-square select-none flex items-center justify-center rounded-xl text-2xl md:text-3xl transition shadow-sm";
  if (value == null) return <div className={`${base} bg-slate-100 text-slate-300`}></div>;
  return (
    <button
      onClick={onClick}
      className={
        base +
        " bg-white hover:bg-indigo-50 active:scale-[0.98] border border-slate-200" +
        (selected ? " ring-4 ring-indigo-400" : "") +
        (shaking ? " shake" : "")
      }
      aria-label={`타일 ${value}`}
    >
      <span className="drop-shadow-sm">{value}</span>
    </button>
  );
}

function formatTime(sec) {
  const m = Math.floor(sec / 60);
  const s = sec % 60;
  return `${String(m).padStart(2, "0")}:${String(s).padStart(2, "0")}`;
}

function pathToInteriorPoints(cells, board) {
  const rows = board.length - 2, cols = board[0].length - 2;
  return cells.map(({ r, c }) => {
    const ri = r - 1, ci = c - 1;
    return { x: (ci + 0.5) / cols, y: (ri + 0.5) / rows };
  });
}

function BoardOverlay({ interiorRows, interiorCols, pathPoints, explosions }) {
  return (
    <div className="absolute inset-0 pointer-events-none">
      <svg className="absolute inset-0 w-full h-full" viewBox={`0 0 ${interiorCols} ${interiorRows}`} preserveAspectRatio="none">
        {pathPoints && (
          <polyline
            points={pathPoints.map((p) => `${p.x * interiorCols},${p.y * interiorRows}`).join(" ")}
            fill="none"
            strokeWidth={0.22}
            strokeLinejoin="round"
            strokeLinecap="round"
            className="[stroke:theme(colors.indigo.500)] drop-shadow"
          />
        )}
      </svg>
      {explosions.map((e) => (<Particles key={e.id} x={e.x} y={e.y} />))}
    </div>
  );
}

function Particles({ x, y, count = 12 }) {
  const particles = useMemo(() => range(count).map((i) => {
    const angle = (2 * Math.PI * i) / count;
    const dist = 40 + (i % 3) * 10;
    const dx = Math.cos(angle) * dist + "px";
    const dy = Math.sin(angle) * dist + "px";
    return { i, dx, dy };
  }), [count]);

  return (
    <div className="absolute" style={{ left: `${x * 100}%`, top: `${y * 100}%`, transform: "translate(-50%,-50%)" }}>
      {particles.map((p) => (
        <span
          key={p.i}
          className="absolute w-1.5 h-1.5 rounded-full bg-amber-400/90 shadow"
          style={{
            animation: "particle-pop 0.7s ease-out forwards",
            transformOrigin: "center",
            "--dx": p.dx,
            "--dy": p.dy,
          }}
        />
      ))}
    </div>
  );
}
