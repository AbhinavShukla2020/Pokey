// What the app asks on graded flops, and who gets through it: N questions of a drill, as its own feed asks for them.
//   nice -n 15 node bot/eval/choosing/flops-today.mjs DRILL LEVEL|hard N [on] [seed] [back]      "on": with the switch FLOP_CHOICE (trust.js)
import fs from "node:fs";
const at = (f) => import(new URL(`../../../trainer/${f}`, import.meta.url));
const [id, level, n = 300, on, seed0 = 7, back] = process.argv.slice(2);
if (on === "on") globalThis.pokeyFlopChoice = "on";
const { install, stopWorkers } = await at("test/core/shim.mjs");
install();
globalThis.pokeyAllSpots = false;
const D = await at("web/js/drills.js");
const { lookOf, sight } = await at("web/js/habits.js");
const { lately } = await at("web/js/pre-sheet.js");
const { byKind, counts, grade, isAggro } = await at("web/js/model.js");
const { classOf, className } = await at("web/js/cards.js");
const { FLOP_HABITS } = await import("./flop-habits.mjs");
await D.flopsIn;
let seed = +seed0;
Math.random = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
const hard = level === "hard";
const [l, seen, boards, had] = [[], [], [], new Map()];
let end = "";
const t0 = Date.now();
for (let i = 0; i < +n; i++) {
  const d = await D.drill(id).make({ stored: true, wide: false, level: hard ? 2 : +level, hard, back: back === "back", avoid: lately(seen.slice(hard ? 0 : -200)), before: [], flops: boards.slice(-40) }).catch((e) => ((end = e.message), null));
  if (!d) break;
  seen.push(d.sig);
  boards.push(d.entry.board.match(/../g).join(""));
  had.set(d.sig, (had.get(d.sig) || 0) + 1);
  const look = lookOf(d);
  const s = sight(d.hero.cards, d.board);
  const sizes = d.acts.map((a, j) => [a, grade(d, j, {})]).filter(([a]) => isAggro(a));
  l.push({ pot: d.entry.match, facing: d.toCall > 0, last: d.entry.pair ? null : null, kinds: byKind(d).map((g) => g.kind), look, s, cat: s.r.cat, draws: s.r.draws.map((x) => x.k).join("+"), best: look.best, board: d.entry.base || d.entry.id, size: sizes.map(([, g]) => (counts(g) ? g.score : null)), sizes: sizes.length });
}
const pc = (a, b) => (b ? `${Math.round((100 * a) / b)}%` : "-").padStart(4);
const show = (name, q) => {
  const ok = (f) => { const m = q.map((x) => x.look.marks[f(x)]).filter((x) => typeof x === "boolean"); return pc(m.filter(Boolean).length, m.length); };
  console.log(`  ${name} (${q.length}): ${FLOP_HABITS[q[0].facing ? "facing" : "own"].map((h) => `${h.id} ${ok((x) => h.play(x.s, x.kinds))}`).join("  ")}`);
  const top = (f) => { const m = {}; for (const x of q) m[f(x)] = (m[f(x)] || 0) + 1; return Object.entries(m).sort((a, b) => b[1] - a[1]); };
  const lessons = top((x) => `${x.cat}${x.draws && " " + x.draws}: ${x.best}`);
  console.log(`     answers ${top((x) => x.best).map(([k, v]) => `${k} ${pc(v, q.length)}`).join(" ")} | hard ${pc(q.filter((x) => x.look.hard).length, q.length)} plain play right ${pc(q.filter((x) => x.look.plain).length, q.length)} neither ${pc(q.filter((x) => !x.look.plain && !x.look.hard).length, q.length)} nobody wrong ${pc(q.filter((x) => x.look.trivial).length, q.length)} not clear ${pc(q.filter((x) => !x.look.clear).length, q.length)} | lessons ${lessons.length}, the five commonest ${pc(lessons.slice(0, 5).reduce((a, x) => a + x[1], 0), q.length)}: ${lessons.slice(0, 5).map(([k, v]) => `${k} ${v}`).join(", ")}`);
};
console.log(`${id}, ${level}${on === "on" ? ", new" : ""}: ${l.length} questions${end && ` (then: ${end})`}, ${had.size} different, ${new Set(l.map((x) => x.board)).size} flops, ${((Date.now() - t0) / l.length / 1000).toFixed(2)} s each`);
for (const pot of [...new Set(l.map((x) => x.pot))].sort()) for (const f of [false, true]) { const q = l.filter((x) => x.pot === pot && x.facing === f); if (q.length) show(`${pot} ${f ? "facing a bet" : "no bet yet"}`, q); }
await stopWorkers();
process.exit(0);
