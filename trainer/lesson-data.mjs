// Solves the flops, turns and rivers the lessons quote, with the app's own engine, and writes
// web/data/lesson-spots.json. Run it again after the preflop strategy or the engine has changed:
//
//   node trainer/lesson-data.mjs PARTS_DIR            solve what is missing in PARTS_DIR, then write the file
//   node trainer/lesson-data.mjs PARTS_DIR 1/2        solve only the first half of the jobs (run 2/2 beside it)
//   ONLY=srp-Kd8c5h,3bet-Ah7h2c                       just these
//   THREADS=1                                         one thread, when something else needs the machine
//
//   node trainer/lesson-data.mjs PARTS_DIR --wide     the wider evidence instead (lesson-wide.mjs), written to test/learn/wide.json
//   MINUTES=120                                       begin no new flop after that long
//
// PARTS_DIR keeps one file per flop, so an interrupted run goes on where it stopped. Empty it to start afresh.
// A few minutes of one core per flop. How often a hand bets settles more slowly than what it is worth, hence the tight targets. No text in the lessons repeats these numbers, so nothing else changes.
import fs from "node:fs";
import path from "node:path";
import { createHash } from "node:crypto";
import { install, nested, Worker, stopWorkers } from "./test/core/shim.mjs";
import { WIDE_JOBS } from "./lesson-wide.mjs";

install();
if (process.env.THREADS === "1") nested.helpers = false;
/** The page stops after a minute; here the answer may take as long as it needs. */
const TARGET = { 3: 0.0015, 4: 0.0025, 5: 0.0015 };
globalThis.Worker = class extends Worker {
  postMessage(m) {
    if (m.req?.op === "solveTo") m = { ...m, req: { ...m.req, target: TARGET[m.req.board.length / 2], maxMs: 30 * 60e3 } };
    super.postMessage(m);
  }
};
const { equity, preflop } = await import("./web/js/engine.js");
// Flops are solved here with the engine's own tree (`flop_sizes`), as they were since December 2026 and as every sentence of the lessons was measured. The app no
// longer solves flops with it (menu.js), so it has to be asked for: `sizes: {}`. Turns and rivers after it are solved again by themselves with the full bets.
globalThis.pokeyDeviceFlops = true;
const { Tree, TURN } = await import("./web/js/tree.js");
const { spread } = await import("./web/js/hhparse.js");
const { CLASS, COMBOS, GROUPS, combo, names, parse, read } = await import("./web/js/cards.js");
const { SEATS } = await import("./web/js/model.js");
const { HOPES, hopeOf } = await import("./web/js/lesson-spots.js");

const SRP = "f f f R f c";
// Each path is read out after the flop is solved. x check, c call, b33 the bet nearest that share of the pot, r raise, else a card.
const FLOP = [["first", ""], ["cbet", "x"], ["small", "x b33"], ["big", "x b75"], ["raised", "x b33 r"]];
const late = (card, id) => [[`${id}-bet`, `x b33 c ${card} x`], [`${id}-face`, `x b33 c ${card} x b100`]];
const JOBS = [
  ...["Kd8c5h", "Ah7h2c", "9s8s6d", "QhJd4c", "7c5d2h", "KhKc7s", "Td9h4h", "Js6s3s", "Tc7d2s", "5h5c3d"].map((b) => ({ id: "srp", line: SRP, board: b, nodes: [...FLOP] })),
  ...["Kc7h3d", "As9c4s", "JhTc7d", "6h5s2c"].map((b) => ({ id: "oop", line: "R f f c f f", board: b, nodes: [["first", ""], ["stab", "x"], ["face", "b33"], ["vsstab", "x b33"]] })),
  ...["Kd8c5h", "Ah7h2c", "9s8s6d", "7c5d2h", "QhJd4c"].map((b) => ({ id: "3bet", line: "f f f R f R c", board: b, nodes: [["first", ""], ["face", "b33"], ["stab", "x"]] })),
  ...[40, 200].flatMap((stack) => ["Kd8c5h", "9s8s6d"].map((b) => ({ id: "deep" + stack, line: SRP, stack, board: b, nodes: [["cbet", "x"], ["small", "x b33"], ["big", "x b75"]] }))),
];
const rivers = (turn, cards) => cards.flatMap((r, i) => [[`river${i}-bet`, `x b33 c ${turn} x b100 c ${r} x`], [`river${i}-face`, `x b33 c ${turn} x b100 c ${r} x b75`]]);
// The turn after a flop that nobody bet: BB first, BTN after another check, BTN against a bet.
const quiet = (card) => [["quiet-first", `x x ${card}`], ["quiet-second", `x x ${card} x`], ["quiet-face", `x x ${card} b50`]];
// Turns and rivers hang below some of the flops above.
const more = (board, nodes) => JOBS.find((j) => j.id === "srp" && j.board === board).nodes.push(...nodes);
more("Kd8c5h", [...late("2s", "turn-blank"), ...late("As", "turn-ace"), ...late("9s", "turn-nine"),
  ...rivers("2s", ["Jc", "2h", "9d"])]);
more("Kd8c5h", quiet("2s"));
more("9s8s6d", quiet("2c"));
more("Ah7h2c", quiet("9s"));
// Opens of the size usual in live games: L is the larger size the charts were trained on.
JOBS.push(...["Kd8c5h", "9s8s6d", "Ah7h2c"].map((b) => ({ id: "live", line: "f f f L f c", board: b, nodes: [["cbet", "x"], ["small", "x b33"], ["big", "x b75"]] })));
// Flops that single questions ask about: check-raises on a low flop with a flush draw, and turn cards on a middling one.
JOBS.push({ id: "srp", line: SRP, board: "9h6h2c", nodes: [...FLOP] },
  { id: "srp", line: SRP, board: "9s7d3h", nodes: [...FLOP, ...late("Kc", "turn-king"), ...late("8c", "turn-eight"), ...late("2c", "turn-blank")] });
// The same flops with only one bet size on them, to see what the second one is worth.
JOBS.push(...["Kd8c5h", "9s8s6d"].flatMap((b) => [0.33, 0.75].map((x) => ({ id: `one${x * 100}`, line: SRP, board: b, sizes: { flopBet: [x] }, nodes: [["first", ""], ["cbet", "x"]] }))));
more("Td9h4h", [...late("2c", "turn-blank"), ...late("Kc", "turn-king"), ...late("2h", "turn-flush"), ...late("8c", "turn-straight"), ...rivers("2c", ["Kh", "Js", "4s"])]);
more("Ah7h2c", [...late("9s", "turn-nine"), ...rivers("9s", ["3h", "Kd"])]);
// `keep`: hands that a lesson draws by name; they are kept wherever they are held at a twentieth of the commonest hand or more.
// For the lessons in late-lessons.js: three turns after one flop, three sizes on a turn and on a river, and the same river after a checked turn.
const face = (id, path, ...sizes) => sizes.map((x) => [`${id}-${x}`, `${path} b${x}`]);
JOBS.push({ id: "late", line: SRP, board: "Qh8h3c", nodes: [["high", "x b33 c Kd x"], ["low", "x b33 c 5s x"], ["pair", "x b33 c 8c x"]] },
  { id: "late", line: SRP, board: "Ks7s4d", keep: ["KdJs", "Qc7c", "5h5c", "AcTs"], nodes: [...face("second", "x b33 c 2c x", 50, 100, 150), ...face("easy", "x b33 c 2c x x 9d x", 33, 75, 130)] },
  // In clubs, since a square of the chart is stored as its first suit: so the flush draws are among the hands.
  { id: "late", line: SRP, board: "KcJc5d", nodes: [["quiet-first", "x x 8d"], ["quiet-late", "x x 8d x"]] },
  { id: "late", line: SRP, board: "9c4c2d", keep: ["Ac7s", "Ac8d", "JdJc", "Kh9s"], nodes: [["two", "x b75 c As x b150 c 7h x"], ["one", "x b75 c As x x 7h x"]] });

async function lineOf(pattern, opt) {
  const line = [];
  for (const t of pattern.split(" ")) {
    if (t !== "R" && t !== "L") line.push(t);
    else {
      const pf = await preflop([...line], { ...opt, ...(t === "L" && { big: true }) });
      line.push("r" + pf.acts.find((a) => a.t === "r" && !a.allin).to);
    }
  }
  return line;
}

/** How both ranges stand on a board: [equity, share of hands with 80% or more] of each player. */
async function standing(reach, board) {
  const l = reach.map((r) => {
    const top = Math.max(...r);
    return [...r].map((w, c) => [c, Math.min(1, Math.round((w / top) * 1e4) / 1e4)]).filter((x) => x[1] > 0.002);
  });
  return Promise.all([0, 1].map(async (p) => {
    const e = await equity({ a: l[p], b: l[1 - p], board, combos: true });
    const w = new Map(l[p]);
    const strong = e.combos.reduce((n, [c, x]) => n + (x >= 0.8 ? w.get(c) || 0 : 0), 0);
    return [e.equity, strong / l[p].reduce((n, x) => n + x[1], 0)].map((x) => Math.round(x * 1e3) / 1e3);
  }));
}

const r2 = (x) => Math.round(x * 100) / 100;
/** One decision as the lessons need it: overall mix, by kind of hand, by square of the chart, and one real hand per square. */
function pack(v, who, keep = []) {
  const na = v.acts.length;
  const groups = GROUPS.map(() => ({ w: 0, f: Array(na).fill(0) }));
  const hopes = HOPES.map(() => ({ w: 0, f: Array(na).fill(0) }));
  const cls = new Map();
  let tot = 0;
  for (const [c, x] of v.hands) {
    const w = v.reach[v.player][c];
    if (w < 1e-4) continue;
    tot += w;
    const g = groups[read(COMBOS[c], v.board).group];
    const k = cls.get(CLASS[c]) || cls.set(CLASS[c], { w: 0, f: Array(na).fill(0), best: null }).get(CLASS[c]);
    const y = hopeOf(COMBOS[c], v.board);
    for (const e of [g, k, ...(y ? [hopes[HOPES.indexOf(y)]] : [])]) {
      e.w += w;
      x.freq.forEach((f, i) => (e.f[i] += w * f));
    }
    if (!k.best || w > k.best[1] + 1e-6) k.best = [c, w, x];
  }
  const top = Math.max(...[...cls.values()].map((k) => k.best[1]));
  const named = keep.map((t) => combo(...parse(t))).filter((c) => v.reach[v.player][c] >= 1e-4 && v.hands.get(c)).map((c) => ({ best: [c, v.reach[v.player][c], v.hands.get(c)] }));
  return {
    p: v.player, who: who[v.player], board: v.board, pot: r2(v.pot), toCall: r2(v.toCall), stacks: v.stacks.map(r2), bets: v.bets.map(r2), exploit: Math.round(v.exploit * 1e4) / 1e4,
    ev: r2(v.ev), // what the player to act wins from here on average, bb
    acts: v.acts.map((a) => a.t + (a.to ?? "") + (a.allin ? "!" : "")), mix: v.mix.map((x) => Math.round(x * 1e3) / 1e3),
    groups: groups.map((g) => [Math.round((g.w / tot) * 1e3) / 1e3, ...g.f.map((f) => Math.round((f / (g.w || 1)) * 100))]),
    // The same for hands without a pair, by the draw they have or, on the river, had: {name: [share of the range, ...%]}
    hopes: Object.fromEntries(hopes.map((g, i) => [HOPES[i], [Math.round((g.w / tot) * 1e3) / 1e3, ...g.f.map((f) => Math.round((f / (g.w || 1)) * 100))]]).filter(([, x]) => x[0] > 0)),
    // [class, share of the class still here, action frequencies...]
    chart: [...cls].filter(([, k]) => k.w / tot > 2e-4).map(([k, e]) => [k, Math.round((e.w / (CLASS.filter((x, c) => x === k && !COMBOS[c].some((q) => v.board.includes(q))).length || 1) / top) * 100), ...e.f.map((f) => Math.round((f / e.w) * 100))]),
    // [combo, frequencies..., values in bb...] only for hands that are really held here
    hands: [...[...cls.values()].filter((k) => k.best[1] > top * 0.25), ...named.filter((k) => k.best[1] > top * 0.05 && !(cls.get(CLASS[k.best[0]]).best[0] === k.best[0] && cls.get(CLASS[k.best[0]]).best[1] > top * 0.25))].map(({ best: [c, , x] }) => [c, ...x.freq.map((f) => Math.round(f * 100)), ...x.ev.map(r2)]),
  };
}

async function run(j) {
  const opt = j.stack ? { stack: j.stack } : {};
  const line = await lineOf(j.line, opt);
  const pf = await preflop(line, opt);
  const live = pf.seats.map((s, i) => (s.folded ? -1 : i)).filter((i) => i >= 0);
  const who = live.map((i) => SEATS[6][i]);
  const board = parse(j.board);
  const tree = new Tree({ ranges: live.map((i) => spread(pf.seats[i].reach, board)), board, pot: pf.pot, stacks: live.map((i) => pf.seats[i].stack), sizes: j.sizes || {}, late: { 2: TURN } });
  const nodes = {};
  for (const [id, p] of j.nodes) {
    const steps = [];
    let trail = [];
    for (const w of p.split(" ").filter(Boolean)) {
      if (/^[2-9TJQKA][cdhs]$/.test(w)) {
        steps.push(w);
        trail.push(w);
        continue;
      }
      const v = await tree.node(steps);
      let i = v.acts.findIndex((a) => a.t === w[0]);
      if (w[0] === "b") {
        const want = +w.slice(1) / 100;
        v.acts.forEach((a, k) => a.t === "b" && !a.allin && (i < 0 || v.acts[i].allin || Math.abs(a.to / v.pot - want) < Math.abs(v.acts[i].to / v.pot - want)) && (i = k));
      }
      if (i < 0) throw new Error(`no ${w} in ${j.id} ${j.board} ${p}`);
      steps.push(i);
      trail.push(v.acts[i].t + (v.acts[i].to ?? ""));
    }
    const v = await tree.node(steps);
    nodes[id] = { ...pack(v, who, j.keep), stand: await standing(v.reach, names(v.board)), trail };
  }
  return { id: j.id, board: j.board, line, stack: j.stack || 100, who, seats: live, pot: r2(pf.pot), left: r2(Math.min(...live.map((i) => pf.seats[i].stack))), nodes };
}

const args = process.argv.slice(2).filter((a) => a !== "--wide");
const wide = process.argv.includes("--wide");
if (!args[0]) throw new Error("say where to keep the parts");
const dir = wide ? path.join(args[0], "wide") : args[0];
fs.mkdirSync(dir, { recursive: true });
const [k, of] = (args[1] || "1/1").split("/").map(Number);
const jobs = wide ? WIDE_JOBS : JOBS;
const file = (j) => path.join(dir, `${j.id}-${j.board}.json`);
/** In one move, so that a run stopped at the wrong moment leaves no half file. */
const write = (to, text) => (fs.writeFileSync(`${to}.${process.pid}`, text), fs.renameSync(`${to}.${process.pid}`, to));
const only = process.env.ONLY?.split(",");
const start = Date.now();
const end = process.env.MINUTES ? start + process.env.MINUTES * 60e3 : Infinity;
let failed = 0;
for (const [i, j] of jobs.entries()) {
  if (only && !only.includes(`${j.id}-${j.board}`)) continue;
  if (i % of !== k - 1 || fs.existsSync(file(j))) continue;
  if (Date.now() > end) break;
  const t = Date.now();
  const cpu = process.cpuUsage();
  try {
    write(file(j), JSON.stringify(await run(j)));
    const c = process.cpuUsage(cpu);
    console.log(j.id, j.board, `${Math.round((Date.now() - t) / 1000)} s, processor ${Math.round((c.user + c.system) / 1e6)} s`);
  } catch (e) {
    failed++;
    console.log(j.id, j.board, "failed:", e.message);
  }
}
await stopWorkers();
const done = jobs.filter((j) => fs.existsSync(file(j)));
const hash = createHash("sha256").update(fs.readFileSync(new URL("./web/data/preflop.bin", import.meta.url))).digest("hex").slice(0, 12);
const book = (spots) => JSON.stringify({ made: new Date().toISOString().slice(0, 10), preflop: hash, spots });
const spots = done.map((j) => JSON.parse(fs.readFileSync(file(j))));
if (wide) {
  // Evidence for the tests only: the app never loads it, so single hands and charts stay out. Unfinished is useful too.
  for (const s of spots) for (const n of Object.values(s.nodes)) delete n.hands, delete n.chart;
  if (spots.length && !only) write(new URL("./test/learn/wide.json", import.meta.url).pathname, book(spots));
  console.log(`${done.length} of ${jobs.length} spots are solved${only ? ", none written to the tests because of ONLY" : ""}`);
} else if (done.length === jobs.length) {
  write(new URL("./web/data/lesson-spots.json", import.meta.url).pathname, book(spots));
  console.log(`wrote ${spots.length} flops`);
}
if (done.length < jobs.length) {
  console.log("some parts are still missing" + (failed ? `, ${failed} failed` : ""));
  if (of === 1 && !only) process.exitCode = 1;
}
