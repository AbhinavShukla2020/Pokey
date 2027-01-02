// What the app asks before the flop, and which single habit gets the most of it right: N questions of a drill, as its own feed asks for them.
//   nice -n 15 node bot/eval/choosing/pre-today.mjs DRILL LEVEL|hard N [seed]
const at = (f) => import(new URL(`../../../trainer/${f}`, import.meta.url));
const [id, level, n = 600, seed0 = 7] = process.argv.slice(2);
const { install, stopWorkers } = await at("test/core/shim.mjs");
install();
globalThis.pokeyAllSpots = false;
const D = await at("web/js/drills.js");
const { lookOf } = await at("web/js/habits.js");
const { lately } = await at("web/js/pre-sheet.js");
const { PRE_HABITS } = await at("web/js/choose.js");
let seed = +seed0;
Math.random = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
const hard = level === "hard";
const [l, seen, had] = [[], [], new Map()];
let end = "";
for (let i = 0; i < +n; i++) {
  const d = await D.drill(id).make({ stored: true, wide: false, level: hard ? 2 : +level, hard, avoid: lately(seen.slice(hard ? 0 : -200)), before: [], flops: [] }).catch((e) => ((end = e.message), null));
  if (!d) break;
  seen.push(d.sig);
  had.set(d.sig, (had.get(d.sig) || 0) + 1);
  l.push({ look: lookOf(d), c: d.hero.cards, seat: d.seats[d.hero.seat].name, sig: d.sig, by: id === "bb-defend" || id === "vs-open" ? ["UTG", "HJ", "CO", "BTN", "SB"][d.key.split("|")[1].split(" ").findIndex((t) => t[0] === "r")] : d.seats[d.hero.seat].name });
}
const pct = (x) => `${Math.round(100 * x)}%`;
const top = (q) => PRE_HABITS(q[0].look.marks).map((h) => { const m = q.map((x) => x.look.marks[h.play(x.c, x.by)]).filter((x) => typeof x === "boolean"); return { id: h.id, r: m.filter(Boolean).length / (m.length || 1), n: m.length }; }).filter((x) => x.n > q.length / 2).sort((a, b) => b.r - a.r);
const show = (name, q) => { const t = top(q); const best = q.reduce((m, x) => ((m[x.look.best] = (m[x.look.best] || 0) + 1), m), {}); console.log(`  ${name} (${q.length}): ${t.slice(0, 4).map((x) => `${pct(x.r)} ${x.id}`).join(" · ")} | answers ${Object.entries(best).map(([k, v]) => `${k} ${pct(v / q.length)}`).join(" ")} | hard ${pct(q.filter((x) => x.look.hard).length / q.length)} nobody wrong ${pct(q.filter((x) => x.look.trivial).length / q.length)} slip ${pct(q.filter((x) => x.look.slip).length / q.length)}`); };
const run = l.map((_, i) => i).filter((i) => i >= 59 && i % 10 === 9).map((i) => pct(top(l.slice(i - 59, i + 1))[0]?.r ?? 0)); // the best habit in each 60 questions
console.log(`best habit in the last 60, every 10 questions: ${run.join(" ")}`);
console.log(`${id}, ${level}: ${l.length} questions${end && ` (then: ${end.slice(0, 90)})`}, ${had.size} different, one at most ${Math.max(...had.values())} times`);
if (l.length) { show("all", l); for (const s of [...new Set(l.map((x) => x.by))]) show(s, l.filter((x) => x.by === s)); }
await stopWorkers();
process.exit(0);
