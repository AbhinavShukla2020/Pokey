// How exact are averages of the river report? The same rivers behind the stored turns and behind the same turns solved finer.
//   node bot/eval/river-exact.mjs A_FOLDER B_FOLDER PICKS.json     prints the table and the verdict by the limits of river-report-plan.md, "The limits"
import fs from "node:fs";
import path from "node:path";
import { stop } from "../../trainer/test/tutor/app.mjs";
import { of, rows } from "../../trainer/rivers-solved.mjs";
const [A, B, P] = process.argv.slice(2);
const picks = JSON.parse(fs.readFileSync(P));
const files = fs.readdirSync(A).filter((f) => f.endsWith(".bin") && fs.existsSync(path.join(B, f)));
const pair = files.map((f) => [A, B].map((d) => rows(path.join(d, f), picks)));
console.log(files.length, "flops, rivers to", Math.max(...pair.flat().map((x) => x.h.river_exploit)).toFixed(5), "turns to", ...[0, 1].map((i) => Math.max(...pair.map((x) => x[i].h.turn_exploit)).toFixed(5)));
const GETS = { bet: [(x) => x.bet], lead: [(x) => x.lead, (x) => x.w], ...Object.fromEntries([33, 75, 130].map((s) => [`fold ${s}`, [(x) => x.fold[s]?.f, (x) => x.fold[s]?.w]])) };
const kinds = ["flush", "pair", "straight", "over", "blank"];
const said = [];
/** `d`: how far one flop's figure moves. The mean of these is a shift that more flops do not take away; the rest shrinks with their number. */
const line = (name, d) => {
  if (d.length < 6) return void console.log(name.padEnd(34), d.length, "flops: too few to judge");
  const m = d.reduce((a, b) => a + b, 0) / d.length, sd = Math.sqrt(d.reduce((a, b) => a + (b - m) ** 2, 0) / (d.length - 1)), se = sd / Math.sqrt(d.length);
  said.push({ name, n: d.length, m, sd, se });
  console.log(name.padEnd(34), String(d.length).padStart(3), `shift ${(m * 100).toFixed(1)} (+-${(se * 200).toFixed(1)}), one flop ${(sd * 100).toFixed(1)}, largest ${(Math.max(...d.map(Math.abs)) * 100).toFixed(1)}`);
};
for (const way of ["x", "b"]) for (const key of ["0.0", "bet"]) for (const [g, [get, w]] of Object.entries(GETS)) {
  const mine = (x) => x.way === way && (key === "bet" ? x.key !== "0.0" : x.key === "0.0");
  const flops = pair.map((x) => x.map((y) => y.rows.filter(mine)));
  line(`${key === "bet" ? "flop bet" : "flop checked"}, ${way === "x" ? "turn checked" : "turn bet"}: ${g}`, flops.map(([a, b]) => [of(a, get, w), of(b, get, w)]).filter(([a, b]) => a !== null && b !== null).map(([a, b]) => b - a));
}
// What a lesson rests on: one kind of river next to the others of the same flop.
for (const k of kinds) for (const [g, [get, w]] of Object.entries(GETS).slice(0, 2)) {
  const gap = (l) => { const [a, b] = [of(l.filter((x) => x.kind === k), get, w), of(l.filter((x) => x.kind !== k), get, w)]; return a === null || b === null ? null : a - b; };
  line(`${k} next to others: ${g}`, pair.flatMap((x) => ["x", "b"].map((way) => x.map((y) => gap(y.rows.filter((r) => r.way === way))))).filter(([a, b]) => a !== null && b !== null).map(([a, b]) => b - a));
}
const LIMIT = { stop: 0.03, average: 0.025, gap: 0.04 };
const bets = said.filter((x) => /^flop.*: bet$/.test(x.name));
console.log(bets.length === 4 && bets.every((x) => Math.abs(x.m) <= LIMIT.stop) ? "PASS: the rivers may be solved" : "STOP: how often the raiser bets moves too much");
/** From how many flops on may a figure be shown: |shift| + 2 of its standard errors over that many flops stays within the limit. */
for (const x of said) { const lim = / next to /.test(x.name) ? LIMIT.gap : LIMIT.average; const room = lim - Math.abs(x.m); console.log(x.name.padEnd(34), room <= 0 ? "never" : `from ${Math.max(8, Math.ceil((2 * x.sd / room) ** 2))} flops`); }
stop();
