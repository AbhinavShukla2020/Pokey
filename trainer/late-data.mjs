// Pots on their way to the turn and the river, for the lessons about those streets: what both players still hold after the
// flop (and the turn) was played as the solver plays it. The app deals a card to one of them and solves the rest at that
// moment (js/late.js), so the questions do not run out. Run it again after the charts or the engine have changed:
//
//   node trainer/late-data.mjs PARTS_DIR      solve what is missing in PARTS_DIR, one flop per file, then write web/data/late-spots.json
//   THREADS=1  MINUTES=60                     as in lesson-data.mjs
import fs from "node:fs";
import path from "node:path";
import { createHash } from "node:crypto";
import { install, nested, stopWorkers } from "./test/core/shim.mjs";

install();
nested.cores = +(process.env.THREADS || 3);
if (nested.cores < 2) nested.helpers = false;
const { preflop } = await import("./web/js/engine.js");
// Flops are solved here with the engine's own tree (`flop_sizes`), as they were since December 2026 and as every sentence of the lessons was measured. The app no
// longer solves flops with it (menu.js), so it has to be asked for: `sizes: {}`. Turns and rivers after it are solved again by themselves with the full bets.
globalThis.pokeyDeviceFlops = true;
const { LATE, TURN, Tree } = await import("./web/js/tree.js");
const { spread } = await import("./web/js/hhparse.js");
const { COMBOS, names, parse } = await import("./web/js/cards.js");
const { SEATS } = await import("./web/js/model.js");
const { realLine } = await import("./web/js/lesson-spots.js");

const LINE = { BTN: "f f f R f c", CO: "f f R f f c", HJ: "f R f f f c", UTG: "R f f f f c" };
// Flop and the turns below which rivers are kept: a mix of high and low, dry and wet, that nothing in the lessons was written from.
const JOBS = [
  ["BTN", "Ks7s4d", "2c", "Jh"], ["CO", "Kc9h4c", "3d", "Ts"], ["HJ", "KhTh3d", "6c", "Qs"], ["UTG", "KsQc6s", "8d", "2h"],
  ["BTN", "Qh8h3c", "5s", "Kd"], ["CO", "QsTd5s", "2h", "9c"], ["HJ", "Qd7s2h", "9d", "Ac"], ["UTG", "Ac5h2d", "Jc", "7s"],
  ["BTN", "8s5s3h", "2d", "Qc"], ["CO", "As8d3h", "6s", "Tc"], ["HJ", "Ad9s5s", "4h", "Kc"], ["UTG", "Js9h4d", "2s", "Kh"],
  ["BTN", "AsTs6d", "3c", "8h"], ["CO", "Jh6h2s", "4c", "Ad"], ["HJ", "8h6c2d", "Jd", "3s"], ["UTG", "Td8d3c", "5h", "As"],
  ["BTN", "Jd8c2h", "5d", "Qs"], ["CO", "9d7c5h", "Kc", "2s"], ["BTN", "Tc6h3s", "4s", "Kd"], ["CO", "Td4s4h", "8c", "Qd"],
  ["BTN", "KdJd5c", "7h", "3s"], ["BTN", "9c4c2d", "Th", "As"], ["BTN", "AhQd7c", "2s", "9h"], ["BTN", "7h7d3s", "Jc", "5c"],
];
/** A part of the hands that take this road, below which the solver had too little to go by. */
const RARE = 0.03;

const r2 = (x) => Math.round(x * 100) / 100;
/** 1326 weights as bytes, the commonest hand 255. */
const packed = (reach) => {
  const top = Math.max(...reach);
  return Buffer.from(Uint8Array.from(reach, (x) => Math.round((x / top) * 255))).toString("base64");
};
/** The start of the next street after action i of a decision. */
function begin(v, i, trail) {
  const m = v.after(i);
  return { board: names(v.board), pot: r2(m.pot), stacks: m.stacks.map(r2), trail, reach: v.reachAfter(i).map(packed) };
}
const bets = (v) => v.acts.map((a, i) => i).filter((i) => v.acts[i].t === "b" && !v.acts[i].allin);
const act = (v, t) => v.acts.findIndex((a) => a.t === t);
const most = (v, l) => l.reduce((a, b) => (v.mix[b] > v.mix[a] ? b : a));
const said = (v, i) => v.acts[i].t + (v.acts[i].to ?? "");

/** The raiser bets, the big blind calls: [start of the next street, steps, trail], or null when that is rare. */
async function called(tree, steps, trail) {
  const root = await tree.node(steps);
  const x = act(root, "x");
  const bet = await tree.node([...steps, x]);
  const b = most(bet, bets(bet));
  if (bet.mix[b] < RARE) return null;
  const face = await tree.node([...steps, x, b]);
  const c = act(face, "c");
  const t = [...trail, "x", said(bet, b), "c"];
  return { v: face, i: c, steps: [...steps, x, b, c], trail: t };
}
async function checked(tree, steps, trail) {
  const root = await tree.node(steps);
  const x = act(root, "x");
  const back = await tree.node([...steps, x]);
  const y = act(back, "x");
  if (back.mix[y] < RARE) return null;
  return { v: back, i: y, steps: [...steps, x, y], trail: [...trail, "x", "x"] };
}

async function run([who, flop, ...turns]) {
  const line = await realLine(LINE[who]);
  const pf = await preflop(line);
  const live = pf.seats.map((s, i) => (s.folded ? -1 : i)).filter((i) => i >= 0);
  const board = parse(flop);
  const tree = new Tree({ ranges: live.map((i) => spread(pf.seats[i].reach, board)), board, pot: pf.pot, stacks: live.map((i) => pf.seats[i].stack), sizes: {}, late: { 2: TURN }, limit: { target: 0.0025, maxMs: 15 * 60e3 }, fine: { target: 0.003, maxMs: 5 * 60e3 } });
  const spot = { who: live.map((i) => SEATS[6][i]), seats: live, line, flop, exploit: (await tree.node([])).exploit, starts: [] };
  const keep = (id, s, more) => s && spot.starts.push({ id, ...begin(s.v, s.i, s.trail), ...more });
  const bet = await called(tree, [], []);
  const quiet = await checked(tree, [], []);
  keep("bet", bet);
  keep("quiet", quiet);
  for (const card of turns) if (bet) {
    const at = [...bet.steps, card];
    const trail = [...bet.trail, card];
    keep("bet bet", await called(tree, at, trail));
    keep("bet quiet", await checked(tree, at, trail));
  }
  return spot;
}

if (!process.argv[2]) throw new Error("say where to keep the parts");
const sha = (f) => createHash("sha256").update(fs.readFileSync(new URL(f, import.meta.url))).digest("hex").slice(0, 12);
const [engine, alike] = [sha("./web/data/engine.wasm"), new URL("./engine/same-answers.json", import.meta.url)];
// An engine shown to give the very answers of an older one goes by that one's name, as in late-measure.mjs.
const from = { preflop: sha("./web/data/preflop.bin"), engine: (fs.existsSync(alike) && JSON.parse(fs.readFileSync(alike))[engine]?.as) || engine };
// Flops solved with other charts, another engine or other bets lie in a folder of their own and are not mixed in.
const dir = path.join(process.argv[2], createHash("sha256").update(JSON.stringify([from, TURN, LATE])).digest("hex").slice(0, 12));
fs.mkdirSync(dir, { recursive: true });
const file = (j) => path.join(dir, `${j[0]}-${j[1]}.json`);
const write = (to, text) => (fs.writeFileSync(`${to}.${process.pid}`, text), fs.renameSync(`${to}.${process.pid}`, to));
const end = process.env.MINUTES ? Date.now() + process.env.MINUTES * 60e3 : Infinity;
for (const j of JOBS) {
  if (fs.existsSync(file(j)) || Date.now() > end) continue;
  const t = Date.now();
  const s = await run(j);
  write(file(j), JSON.stringify(s));
  console.log(...j, `${Math.round((Date.now() - t) / 1000)} s, flop to ${s.exploit.toFixed(4)},`, s.starts.map((x) => x.id).join(", "));
}
await stopWorkers();
const done = JOBS.filter((j) => fs.existsSync(file(j)));
if (done.length === JOBS.length) {
  write(new URL("./web/data/late-spots.json", import.meta.url).pathname, JSON.stringify({ made: new Date().toLocaleDateString("sv"), ...from, spots: done.map((j) => JSON.parse(fs.readFileSync(file(j)))) }));
  console.log(`wrote ${done.length} flops`);
} else console.log(`${done.length} of ${JOBS.length} flops are solved`);
