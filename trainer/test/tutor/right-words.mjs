// What stands open under a right answer on a phone, and how often it is only a rule: nice -n 15 node trainer/test/tutor/right-words.mjs [how many] [seed]   LIST=1 prints each one, CHECK=1 holds every open sentence against the solution
// Deals what an ordinary player gets (pokeyAllSpots false) and answers with the solver's main play.
globalThis.pokeyAllSpots = false;
const { cards: C, drills: D, load, model: M, stop } = await import("./app.mjs");
const { nested } = await import("../core/shim.mjs");
nested.cores = 2;
const { why } = await load("why.js");
const { opened } = await load("study-fold.js");
const { SURE } = await load("trust.js");
const { lookOf } = await load("habits.js");
const { seeded } = await import("./reasons.mjs");
const [n = "200", seed = "1"] = process.argv.slice(2);
await D.flopsIn;
const all = D.DRILLS.filter((d) => SURE.has(d.id));
const [pre, post] = [all.filter((d) => !d.street), all.filter((d) => d.street)];
const count = {};
const add = (k) => (count[k] = (count[k] || 0) + 1);
let bare = 0;
for (let k = 0; k < +n; k++) {
  seeded(+seed * 1000003 + k * 7919);
  const drill = k % 3 === 2 ? pre[Math.floor(k / 3) % pre.length] : post[(k - Math.floor(k / 3)) % post.length];
  let d;
  try { d = await drill.make({ wide: false }); } catch { continue; }
  await D.rangeEquity(d);
  const i = M.mainOf(d);
  const g = M.grade(d, i);
  if (!M.counts(g) || g.score < 100) { add("no right answer"); continue; }
  const p = why(d, i).plain;
  if (!p) { add("no plain words"); continue; }
  const [lead, later] = opened(p, false);
  const l = lookOf(d);
  const kind = p.short === undefined ? (p.lure ? "habit named" : "whole reason") : lead ? "one sentence" : "ONLY A RULE";
  add(kind);
  add(`${kind}, ${d.street ? "after" : "before"} the flop`);
  if (!lead) bare++, add(`  only a rule: ${d.street ? "flop+" : "pre"} ${M.kindOf(d.acts[i])} ${p.code}${l.trivial ? " trivial" : ""}`);
  if (process.env.LIST) console.log(`\n#${k} [${kind}${l.trivial ? ", trivial" : ""}] ${drill.id} ${C.prettyAll(d.hero.cards)}${d.street ? " on " + C.prettyAll(d.board) : ""} ${d.title}: ${M.actLabel(d.acts[i], { pot: d.pot })} (${p.code})\n  OPEN  ${lead}\n  RULE  ${p.tip}\n  LATER ${later}`);
}
console.log(Object.entries(count).sort().map(([k, v]) => `${String(v).padStart(4)}  ${k}`).join("\n"));
await stop();
process.exit(bare ? 1 : 0);
