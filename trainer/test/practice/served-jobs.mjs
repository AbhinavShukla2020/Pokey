// Turns the hands written by served.mjs into jobs for the exact solver (engine/examples/recheck.rs).
//   node trainer/test/practice/served-jobs.mjs SERVED.jsonl MODE [n,n,...] > jobs.jsonl
//   MODE street: the street of the decision only, from the ranges the app had there (turns and rivers)
//        whole:  everything from the flop on, solved exactly, so that the ranges are checked as well. Sorted by flop, which is then solved once.
// Hands dealt in other suits are turned back to the suits their flop was solved in.
import fs from "node:fs";
import * as A from "../tutor/app.mjs";
const { cards: C } = A;
const pool = await A.load("flop-pool.js");
const { preflop } = await A.load("engine.js");
const [, , file, mode = "street", only] = process.argv;
const want = only && new Set(only.split(",").map(Number));
const list = fs.readFileSync(file, "utf8").trim().split("\n").map((l) => JSON.parse(l)).filter((x) => !want || want.has(x.n));
const env = (k, or) => (process.env[k] ? process.env[k].split(",").map(Number) : or);
const targets = env("TARGETS", [0.001, 0.0003, 0.0001]);
const minutes = env("MINUTES", [12, 2, 0.5]);
const sizes = process.env.SIZES ? JSON.parse(process.env.SIZES) : undefined;

/** The suits of the flop as it was solved: "f:line:100:Kd8c5h", or a stored flop's "btn-bb4-Kd8c5h". */
const own = (x) => (x.entry.base || x.key.split("|")[0]).split(/[:-]/).pop();
export const turnOf = (x) => pool.between(C.parse(x.entry.board), C.parse(own(x)));
const swap = (p, c) => (c & ~3) | p[c & 3];
const text = (p, t) => C.parse(t).map((c) => C.name(swap(p, c))).join("");
const jobs = [];
for (const x of list) {
  const p = turnOf(x);
  const hero = C.combo(...C.parse(x.hero).map((c) => swap(p, c)));
  const base = { id: x.n, hero, targets, minutes, sizes };
  if (mode === "street") {
    if (x.street === 1) continue;
    jobs.push({ ...base, board: text(p, x.frame.board), pot: x.frame.pot, stack: x.frame.stack, steps: x.local.slice(x.frame.steps.length),
      ranges: x.frame.ranges.map((r) => { const top = Math.max(...r.map((h) => h[1])); return r.filter((h) => h[1] > 0.01 * top).map(([c, w]) => [C.combo(...C.COMBOS[c].map((q) => swap(p, q))), w / top]); }) });
    continue;
  }
  const n = x.line.length;
  const pf = await preflop(x.line, n === 6 ? {} : { players: n });
  const seats = pf.seats.map((s, i) => (s.folded ? -1 : i)).filter((i) => i >= 0);
  const board = own(x);
  const dead = C.parse(board);
  jobs.push({ ...base, board, pot: x.entry.pot, stack: [x.entry.stack, x.entry.stack], steps: x.path.map((s) => (typeof s === "string" ? text(p, s) : s)),
    ranges: seats.map((s) => C.COMBOS.flatMap((c, i) => (dead.includes(c[0]) || dead.includes(c[1]) || !pf.seats[s].reach[C.CLASS[i]] ? [] : [[i, pf.seats[s].reach[C.CLASS[i]]]]))) });
}
if (mode === "whole") jobs.sort((a, b) => (a.board + a.pot + a.ranges[0].length + "|" + a.ranges[1].length).localeCompare(b.board + b.pot + b.ranges[0].length + "|" + b.ranges[1].length));
for (const j of jobs) console.log(JSON.stringify(j));
await A.stop();
