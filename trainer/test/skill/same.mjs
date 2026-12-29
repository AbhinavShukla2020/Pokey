// Are the hands the app deals as hard as those the calibration ran on? node trainer/test/skill/same.mjs DEALT.jsonl (from dealt.mjs)
// The same players answer both, many times over; printed is their share right among deceiving hands, by kind of decision.
import fs from "node:fs";
import { rng } from "../core/shim.mjs";
import { EYES, LADDER } from "./players.mjs";
import { readPool } from "./pool.mjs";
import { calibrate } from "./simulate.mjs";
import { JOBS, readSlot, sightOf } from "../../web/js/skill-test.js";
const raiserOf = (x) => !["BB", "SB"].includes(x.a[0].p);
const dealt = fs.readFileSync(process.argv[2], "utf8").trim().split("\n").map((l) => JSON.parse(l)).filter((x) => x.a).map((x) => ({ slot: x.got, best: x.best, kinds: x.kinds, cost: x.cost, street: x.a[0].s, sight: sightOf({ cards: x.a[0].c, board: x.a[0].b || [], kinds: x.kinds, raiser: raiserOf(x) }) }));
const pool = readPool([new URL("./stock.jsonl.gz", import.meta.url).pathname]);
const players = { ...LADDER, ...EYES };
const sim = calibrate(pool, players, 400);
console.log(`${dealt.length} dealt hands. Right, dealt / simulated, in %\n${"".padEnd(28)}${["plain", "hard", ...Object.keys(JOBS)].map((s) => s.padStart(9)).join("")}`);
for (const [name, play] of Object.entries(players)) {
  const r = rng(5);
  const of = (f) => { const l = dealt.filter(f); let ok = 0; for (const h of l) for (let i = 0; i < 300; i++) ok += h.cost[h.kinds.indexOf(play(h, r, i % 15))] < 0; return Math.round((100 * ok) / (300 * l.length)); };
  const was = (f) => ((l) => Math.round((100 * l.filter((x) => x.ok).length) / l.length))(sim[name].list.flat().filter(f));
  const cols = [["sort", "plain"], ["sort", "hard"], ...Object.keys(JOBS).map((j) => ["job", j])];
  console.log(name.padEnd(28) + cols.map(([k, v]) => `${of((h) => readSlot(h.slot)[k] === v)}/${was((x) => x[k] === v)}`.padStart(9)).join(""));
}
