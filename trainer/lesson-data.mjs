// Solves the flops, turns and rivers the lessons quote, with the app's own engine, and writes
// web/data/lesson-spots.json. Run it again after the preflop strategy or the engine has changed:
//
//   node trainer/lesson-data.mjs PARTS_DIR            solve what is missing in PARTS_DIR, then write the file
//   node trainer/lesson-data.mjs PARTS_DIR 1/2        solve only the first half of the jobs (run 2/2 beside it)
//
// PARTS_DIR keeps one file per flop, so an interrupted run goes on where it stopped. Empty it to start afresh.
// A few minutes of one core per flop. How often a hand bets settles more slowly than what it is worth, hence the tight targets. No text in the lessons repeats these numbers, so nothing else changes.
import fs from "node:fs";
import path from "node:path";
import { createHash } from "node:crypto";
import { install, Worker, stopWorkers } from "./test/core/shim.mjs";

install();
/** The page stops after a minute; here the answer may take as long as it needs. */
const TARGET = { 3: 0.0015, 4: 0.0025, 5: 0.0015 };
globalThis.Worker = class extends Worker {
  postMessage(m) {
    if (m.req?.op === "solveTo") m = { ...m, req: { ...m.req, target: TARGET[m.req.board.length / 2], maxMs: 30 * 60e3 } };
    super.postMessage(m);
  }
};
const { preflop } = await import("./web/js/engine.js");
const { Tree } = await import("./web/js/tree.js");
const { spread } = await import("./web/js/hhparse.js");
const { CLASS, COMBOS, GROUPS, parse, read } = await import("./web/js/cards.js");
const { SEATS } = await import("./web/js/model.js");

const SRP = "f f f R f c";
// Each path is read out after the flop is solved. x check, c call, b33 the bet nearest that share of the pot, r raise, else a card.
const FLOP = [["first", ""], ["cbet", "x"], ["small", "x b33"], ["big", "x b75"], ["raised", "x b33 r"]];
const late = (card, id) => [[`${id}-bet`, `x b33 c ${card} x`], [`${id}-face`, `x b33 c ${card} x b75`]];
const JOBS = [
  ...["Kd8c5h", "Ah7h2c", "9s8s6d", "QhJd4c", "7c5d2h", "KhKc7s", "Td9h4h", "Js6s3s", "Tc7d2s", "5h5c3d"].map((b) => ({ id: "srp", line: SRP, board: b, nodes: [...FLOP] })),
  ...["Kc7h3d", "As9c4s", "JhTc7d", "6h5s2c"].map((b) => ({ id: "oop", line: "R f f c f f", board: b, nodes: [["first", ""], ["stab", "x"], ["face", "b33"], ["vsstab", "x b33"]] })),
  ...["Kd8c5h", "Ah7h2c", "9s8s6d", "7c5d2h", "QhJd4c"].map((b) => ({ id: "3bet", line: "f f f R f R c", board: b, nodes: [["first", ""], ["face", "b33"], ["stab", "x"]] })),
  ...[40, 200].flatMap((stack) => ["Kd8c5h", "9s8s6d"].map((b) => ({ id: "deep" + stack, line: SRP, stack, board: b, nodes: [["cbet", "x"], ["small", "x b33"], ["big", "x b75"]] }))),
];
const rivers = (turn, cards) => cards.flatMap((r, i) => [[`river${i}-bet`, `x b33 c ${turn} x b75 c ${r} x`], [`river${i}-face`, `x b33 c ${turn} x b75 c ${r} x b75`]]);
// Turns and rivers hang below some of the flops above.
const more = (board, nodes) => JOBS.find((j) => j.id === "srp" && j.board === board).nodes.push(...nodes);
more("Kd8c5h", [...late("2s", "turn-blank"), ...late("As", "turn-ace"), ...late("9s", "turn-nine"),
  ...rivers("2s", ["Jc", "2h", "9d"])]);
more("Td9h4h", [...late("2c", "turn-blank"), ...late("Kc", "turn-king"), ...late("2h", "turn-flush"), ...late("8c", "turn-straight"), ...rivers("2c", ["Kh", "Js", "4s"])]);
more("Ah7h2c", [...late("9s", "turn-nine"), ...rivers("9s", ["3h", "Kd"])]);

async function lineOf(pattern, opt) {
  const line = [];
  for (const t of pattern.split(" ")) {
    if (t !== "R") line.push(t);
    else {
      const pf = await preflop([...line], opt);
      line.push("r" + pf.acts.find((a) => a.t === "r" && !a.allin).to);
    }
  }
  return line;
}

const r2 = (x) => Math.round(x * 100) / 100;
/** One decision as the lessons need it: overall mix, by kind of hand, by square of the chart, and one real hand per square. */
function pack(v, who) {
  const na = v.acts.length;
  const groups = GROUPS.map(() => ({ w: 0, f: Array(na).fill(0) }));
  const cls = new Map();
  let tot = 0;
  for (const [c, x] of v.hands) {
    const w = v.reach[v.player][c];
    if (w < 1e-4) continue;
    tot += w;
    const g = groups[read(COMBOS[c], v.board).group];
    const k = cls.get(CLASS[c]) || cls.set(CLASS[c], { w: 0, f: Array(na).fill(0), best: null }).get(CLASS[c]);
    for (const e of [g, k]) {
      e.w += w;
      x.freq.forEach((f, i) => (e.f[i] += w * f));
    }
    if (!k.best || w > k.best[1] + 1e-6) k.best = [c, w, x];
  }
  const top = Math.max(...[...cls.values()].map((k) => k.best[1]));
  return {
    p: v.player, who: who[v.player], board: v.board, pot: r2(v.pot), toCall: r2(v.toCall), stacks: v.stacks.map(r2), bets: v.bets.map(r2), exploit: Math.round(v.exploit * 1e4) / 1e4,
    acts: v.acts.map((a) => a.t + (a.to ?? "") + (a.allin ? "!" : "")), mix: v.mix.map((x) => Math.round(x * 1e3) / 1e3),
    groups: groups.map((g) => [Math.round((g.w / tot) * 1e3) / 1e3, ...g.f.map((f) => Math.round((f / (g.w || 1)) * 100))]),
    // [class, share of the class still here, action frequencies...]
    chart: [...cls].filter(([, k]) => k.w / tot > 2e-4).map(([k, e]) => [k, Math.round((e.w / (CLASS.filter((x, c) => x === k && !COMBOS[c].some((q) => v.board.includes(q))).length || 1) / top) * 100), ...e.f.map((f) => Math.round((f / e.w) * 100))]),
    // [combo, frequencies..., values in bb...] only for hands that are really held here
    hands: [...cls.values()].filter((k) => k.best[1] > top * 0.25).map(({ best: [c, , x] }) => [c, ...x.freq.map((f) => Math.round(f * 100)), ...x.ev.map(r2)]),
  };
}

async function run(j) {
  const opt = j.stack ? { stack: j.stack } : {};
  const line = await lineOf(j.line, opt);
  const pf = await preflop(line, opt);
  const live = pf.seats.map((s, i) => (s.folded ? -1 : i)).filter((i) => i >= 0);
  const who = live.map((i) => SEATS[6][i]);
  const board = parse(j.board);
  const tree = new Tree({ ranges: live.map((i) => spread(pf.seats[i].reach, board)), board, pot: pf.pot, stacks: live.map((i) => pf.seats[i].stack) });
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
    nodes[id] = { ...pack(await tree.node(steps), who), trail };
  }
  return { id: j.id, board: j.board, line, stack: j.stack || 100, who, seats: live, pot: r2(pf.pot), left: r2(Math.min(...live.map((i) => pf.seats[i].stack))), nodes };
}

const dir = process.argv[2];
if (!dir) throw new Error("say where to keep the parts");
fs.mkdirSync(dir, { recursive: true });
const [k, of] = (process.argv[3] || "1/1").split("/").map(Number);
const file = (j) => path.join(dir, `${j.id}-${j.board}.json`);
for (const [i, j] of JOBS.entries()) {
  if (i % of !== k - 1 || fs.existsSync(file(j))) continue;
  const t = Date.now();
  try {
    fs.writeFileSync(file(j), JSON.stringify(await run(j)));
    console.log(j.id, j.board, Math.round((Date.now() - t) / 1000) + " s");
  } catch (e) {
    console.log(j.id, j.board, "failed:", e.message);
  }
}
await stopWorkers();
if (JOBS.every((j) => fs.existsSync(file(j)))) {
  const hash = createHash("sha256").update(fs.readFileSync(new URL("./web/data/preflop.bin", import.meta.url))).digest("hex").slice(0, 12);
  const spots = JOBS.map((j) => JSON.parse(fs.readFileSync(file(j))));
  fs.writeFileSync(new URL("./web/data/lesson-spots.json", import.meta.url), JSON.stringify({ made: new Date().toISOString().slice(0, 10), preflop: hash, spots }));
  console.log(`wrote ${spots.length} flops`);
} else {
  console.log("some parts are still missing");
  if (of === 1) process.exitCode = 1;
}
